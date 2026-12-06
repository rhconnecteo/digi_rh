import './FprSelection.css'

function FprSelection({ fprs, selectedFprId, onSelectFpr, isLoading, error, onRetry }) {
  return (
    <div className="linked-fpr-selection">
      <label>
        <span>FPR sélectionnée</span>
        <select
          value={selectedFprId}
          onChange={(event) => onSelectFpr(event.target.value)}
          disabled={isLoading || fprs.length === 0}
        >
          {fprs.length === 0 && <option value="">Aucune FPR disponible</option>}
          {fprs.map((fpr) => (
            <option key={fpr.id} value={fpr.id}>
              {fpr.nom_fpr} — {fpr.demandeur}
            </option>
          ))}
        </select>
      </label>
      {isLoading && <span className="selection-hint">Chargement des FPR…</span>}
      {error && (
        <div className="selection-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onRetry}>Réessayer</button>
        </div>
      )}
    </div>
  )
}

export default FprSelection
