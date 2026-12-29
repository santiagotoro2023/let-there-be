import { useTranslation } from 'react-i18next'
import { removeDocument, type SampleDocument } from '../../sample/documents'
import { ConfirmDialog, toast } from '../../ui'

export function TrashDialog({
  document,
  onClose,
  onGone,
}: {
  document: SampleDocument
  onClose: () => void
  onGone: () => void
}) {
  const { t } = useTranslation()
  const { id, title: name } = document
  return (
    <ConfirmDialog
      open
      onClose={onClose}
      title={t('documents.trashAsk', { name })}
      description={t('documents.trashText')}
      confirm={t('documents.trash')}
      destructive
      onConfirm={() => {
        toast.done(t('documents.trashed', { name }), { undo: removeDocument(id) })
        onGone()
      }}
    />
  )
}
