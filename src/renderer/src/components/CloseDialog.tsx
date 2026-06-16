interface Props {
  /** Title of the currently active tab, shown in the prompt. */
  activeTitle: string | null
  onCloseTab: () => void
  onQuit: () => void
  onCancel: () => void
}

/**
 * Shown when the user clicks the window's close button. Per spec, the X never
 * closes everything outright — it asks. Closing all still remembers the
 * session, which is restored on next launch.
 */
export default function CloseDialog({
  activeTitle,
  onCloseTab,
  onQuit,
  onCancel
}: Props): JSX.Element {
  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 className="modal__title">Close GlyphTerm?</h2>
        <p className="modal__body">
          Your tabs are remembered and will reopen next time.
        </p>
        <div className="modal__actions">
          {activeTitle && (
            <button className="modal__btn" onClick={onCloseTab}>
              Close “{activeTitle}” tab
            </button>
          )}
          <button className="modal__btn modal__btn--danger" onClick={onQuit}>
            Close all &amp; quit
          </button>
          <button className="modal__btn modal__btn--ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
