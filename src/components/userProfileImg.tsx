
import { ReactElement } from 'react';

interface UserProfileImgProps {
  name: string;
  imageUrl?: string | null;
  size?: 'md' | 'lg';
}

const initialsFromName = (name: string) =>
  name
    .split(' ')
    .map(part => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export default function UserProfileImg({ name, imageUrl, size = 'md' }: UserProfileImgProps): ReactElement {
  const dimensionClass = size === 'lg' ? 'h-14 w-14' : 'h-10 w-10';
  const textClass = size === 'lg' ? 'text-lg' : 'text-base';

  return imageUrl ? (
    <img
      src={imageUrl}
      alt={name}
      className={`${dimensionClass} rounded-full border border-white/30 object-cover`}
    />
  ) : (
    <div className={`flex items-center justify-center rounded-full bg-brand-indigo/80 font-semibold text-white ${dimensionClass} ${textClass}`}>
      {initialsFromName(name)}
    </div>
  );
}
