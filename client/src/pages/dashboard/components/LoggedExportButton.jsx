import { ExportButton } from '@rfdtech/components';

/**
 * ExportButton that also reports what was exported, so CSV and Excel downloads
 * reach the Audit Log like PDFs do. The design-system button has no callback;
 * React bubbles the menu's clicks up to this wrapper even though the menu is
 * rendered in a portal.
 */
export default function LoggedExportButton({ onExport, ...props }) {
  const handleClick = (e) => {
    const label = e.target.closest?.('.clet-popover__menu-item')?.textContent || '';
    if (/csv/i.test(label)) onExport(props.filename, 'CSV', props.data.length);
    else if (/excel/i.test(label)) onExport(props.filename, 'Excel', props.data.length);
  };
  return (
    <span className="portal-export" onClick={handleClick}>
      <ExportButton {...props} />
    </span>
  );
}
