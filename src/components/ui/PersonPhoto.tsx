// A person's picture in a circle, or the first letter of their name.
import { mediaUrl } from '../../lib/platform.ts';

export function PersonPhoto({ src, name, size = 48 }: { src?: string | null; name: string; size?: number }) {
  const url = mediaUrl(src);
  const style = { width: size, height: size, fontSize: size * 0.42 };
  if (url) return <img className="avatar person-photo" src={url} alt="" style={style} />;
  return (
    <span className="avatar" style={style} aria-hidden="true">
      {name.trim()[0]?.toUpperCase() ?? '?'}
    </span>
  );
}
