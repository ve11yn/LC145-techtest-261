use std::sync::Arc;

use crate::models::{
    ReportFilterInput, ReportTransactionRow, TransactionFilterInput, TransactionListItem,
};

pub trait Specification<T>: Send + Sync {
    fn is_satisfied_by(&self, candidate: &T) -> bool;
}

pub struct CompositeSpecification<T> {
    specs: Vec<Box<dyn Specification<T>>>,
}

impl<T> CompositeSpecification<T> {
    pub fn new() -> Self {
        Self { specs: Vec::new() }
    }

    pub fn push(&mut self, spec: Box<dyn Specification<T>>) {
        self.specs.push(spec);
    }

    pub fn is_empty(&self) -> bool {
        self.specs.is_empty()
    }
}

impl<T> Specification<T> for CompositeSpecification<T> {
    fn is_satisfied_by(&self, candidate: &T) -> bool {
        self.specs
            .iter()
            .all(|spec| spec.is_satisfied_by(candidate))
    }
}

struct ClosureSpecification<T> {
    predicate: Arc<dyn Fn(&T) -> bool + Send + Sync>,
}

impl<T> ClosureSpecification<T> {
    fn new(predicate: impl Fn(&T) -> bool + Send + Sync + 'static) -> Self {
        Self {
            predicate: Arc::new(predicate),
        }
    }
}

impl<T> Specification<T> for ClosureSpecification<T> {
    fn is_satisfied_by(&self, candidate: &T) -> bool {
        (self.predicate)(candidate)
    }
}

fn boxed_spec<T: 'static>(
    predicate: impl Fn(&T) -> bool + Send + Sync + 'static,
) -> Box<dyn Specification<T>> {
    Box::new(ClosureSpecification::new(predicate))
}

fn sanitize_option(value: &Option<String>) -> Option<String> {
    value
        .as_ref()
        .map(|raw| raw.trim())
        .filter(|trimmed| !trimmed.is_empty())
        .map(|trimmed| trimmed.to_string())
}

pub fn filter_transactions(
    items: Vec<TransactionListItem>,
    filters: &TransactionFilterInput,
) -> Vec<TransactionListItem> {
    let spec = build_transaction_spec(filters);
    apply_specification(items, &spec)
}

pub fn filter_report_rows(
    rows: Vec<ReportTransactionRow>,
    filters: &ReportFilterInput,
) -> Vec<ReportTransactionRow> {
    let spec = build_report_spec(filters);
    apply_specification(rows, &spec)
}

fn apply_specification<T>(items: Vec<T>, spec: &CompositeSpecification<T>) -> Vec<T> {
    if spec.is_empty() {
        return items;
    }

    items
        .into_iter()
        .filter(|item| spec.is_satisfied_by(item))
        .collect()
}

fn build_transaction_spec(
    filters: &TransactionFilterInput,
) -> CompositeSpecification<TransactionListItem> {
    let mut spec = CompositeSpecification::new();

    if let Some(date) = sanitize_option(&filters.date) {
        spec.push(boxed_spec(move |txn: &TransactionListItem| {
            txn.date == date
        }));
    }

    if let Some(room_number) = sanitize_option(&filters.room_number) {
        let needle = room_number.to_ascii_lowercase();
        spec.push(boxed_spec(move |txn: &TransactionListItem| {
            txn.room_number
                .as_ref()
                .map(|room| room.to_ascii_lowercase() == needle)
                .unwrap_or(false)
        }));
    }

    if let Some(subject_code) = sanitize_option(&filters.subject_code) {
        let needle = subject_code.to_ascii_lowercase();
        spec.push(boxed_spec(move |txn: &TransactionListItem| {
            txn.subject_code.to_ascii_lowercase().contains(&needle)
        }));
    }

    if let Some(subject_name) = sanitize_option(&filters.subject_name) {
        let keyword = subject_name.to_ascii_lowercase();
        spec.push(boxed_spec(move |txn: &TransactionListItem| {
            txn.subject_name
                .as_ref()
                .map(|name| name.to_ascii_lowercase().contains(&keyword))
                .unwrap_or(false)
        }));
    }

    if let Some(status) = filters.status.clone() {
        spec.push(boxed_spec(move |txn: &TransactionListItem| {
            txn.status == status
        }));
    }

    if let Some(keyword) = sanitize_option(&filters.proctor_keyword) {
        let lowered = keyword.to_ascii_lowercase();
        spec.push(boxed_spec(move |txn: &TransactionListItem| {
            let initial_match = txn
                .proctor_initial
                .as_ref()
                .map(|initial| initial.to_ascii_lowercase().contains(&lowered))
                .unwrap_or(false);
            let name_match = txn
                .proctor_name
                .as_ref()
                .map(|name| name.to_ascii_lowercase().contains(&lowered))
                .unwrap_or(false);
            initial_match || name_match
        }));
    }

    spec
}

fn build_report_spec(filters: &ReportFilterInput) -> CompositeSpecification<ReportTransactionRow> {
    let mut spec = CompositeSpecification::new();

    if let Some(date) = sanitize_option(&filters.date) {
        spec.push(boxed_spec(move |row: &ReportTransactionRow| {
            row.date == date
        }));
    }

    if let Some(room_number) = sanitize_option(&filters.room_number) {
        let needle = room_number.to_ascii_lowercase();
        spec.push(boxed_spec(move |row: &ReportTransactionRow| {
            row.room_number
                .as_ref()
                .map(|room| room.to_ascii_lowercase() == needle)
                .unwrap_or(false)
        }));
    }

    if let Some(subject_keyword) = sanitize_option(&filters.subject_keyword) {
        let keyword = subject_keyword.to_ascii_lowercase();
        spec.push(boxed_spec(move |row: &ReportTransactionRow| {
            let code_match = row.subject_code.to_ascii_lowercase().contains(&keyword);
            let name_match = row
                .subject_name
                .as_ref()
                .map(|name| name.to_ascii_lowercase().contains(&keyword))
                .unwrap_or(false);
            code_match || name_match
        }));
    }

    if let Some(proctor_keyword) = sanitize_option(&filters.proctor_keyword) {
        let lowered = proctor_keyword.to_ascii_lowercase();
        spec.push(boxed_spec(move |row: &ReportTransactionRow| {
            let initial_match = row
                .proctor_initial
                .as_ref()
                .map(|initial| initial.to_ascii_lowercase().contains(&lowered))
                .unwrap_or(false);
            let name_match = row
                .proctor_name
                .as_ref()
                .map(|name| name.to_ascii_lowercase().contains(&lowered))
                .unwrap_or(false);
            initial_match || name_match
        }));
    }

    spec
}
