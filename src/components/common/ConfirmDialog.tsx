import { usePdfStore } from '../../store'
import { Modal } from './Modal'

export function ConfirmDialog() {
  const confirm = usePdfStore((s) => s.confirm)
  const closeConfirm = usePdfStore((s) => s.closeConfirm)

  if (!confirm) return null

  const handleConfirm = () => {
    closeConfirm()
    confirm.onConfirm()
  }

  const handleCancel = () => {
    closeConfirm()
    confirm.onCancel?.()
  }

  return (
    <Modal
      open={!!confirm}
      title={confirm.title}
      role="alertdialog"
      ariaLabelledBy="confirm-title"
      ariaDescribedBy="confirm-message"
      onClose={handleCancel}
    >
      <p id="confirm-message" className="modal-message">
        {confirm.message}
      </p>
      <div className="modal-actions">
        <button className="secondary" onClick={handleCancel}>
          {confirm.cancelLabel || 'Cancel'}
        </button>
        <button className="primary" onClick={handleConfirm}>
          {confirm.confirmLabel || 'Continue'}
        </button>
      </div>
    </Modal>
  )
}
