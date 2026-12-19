import { FiTrash2 } from 'react-icons/fi';
import {
  Button, Dialog, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription,
} from '@rfdtech/components';

/** Asks before a permanent delete. Open while `title` is set. */
export default function ConfirmDelete({ title, children, onConfirm, onCancel }) {
  return (
    <Dialog open={!!title} onOpenChange={(o) => !o && onCancel()}>
      <DialogPortal>
        <DialogOverlay />
        <DialogContent>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{children}</DialogDescription>
          <div className="inv-actions" style={{ marginTop: '1rem' }}>
            <Button variant="destructive" onClick={onConfirm}><FiTrash2 /> Delete</Button>
            <Button variant="ghost" onClick={onCancel}>Cancel</Button>
          </div>
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
