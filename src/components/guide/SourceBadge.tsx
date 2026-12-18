interface SourceBadgeProps {
  url?: string | null;
  linkResponded?: boolean;
  details?: boolean;
}

function parseSourceUrl(value?: string | null) {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

export default function SourceBadge({ url, linkResponded = false, details = false }: SourceBadgeProps) {
  const source = parseSourceUrl(url);
  if (!source) {
    return <span className="text-xs text-slate-500">No source link</span>;
  }

  const label = details ? 'View source' : linkResponded ? 'Link checked' : 'Source located';
  const explanation = linkResponded
    ? 'The source URL responded during the scan. Housing availability requires separate evidence.'
    : 'A source URL is on file. Housing availability requires separate evidence.';

  return (
    <a
      href={source.href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={event => event.stopPropagation()}
      title={explanation}
      aria-label={label + ' — open ' + source.hostname}
      className={details ? "text-xs text-sky-700 hover:underline" : "inline-flex items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 hover:underline"}
    >
      {label}<span aria-hidden="true">↗</span>
    </a>
  );
}
