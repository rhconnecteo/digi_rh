import { useMemo, useState } from 'react'
import './DashboardRecrutement.css'

const recruitmentChannels = [
  { label: 'Facebook', enabled: 'facebook', cvs: 'nombre_f', planned: 'entretien_prevu_f', completed: 'entretien_realise_f' },
  { label: 'LinkedIn', enabled: 'linkedin', cvs: 'nombre_l', planned: 'entretien_prevu_l', completed: 'entretien_realise_l' },
  { label: 'Success Corner', enabled: 'success_corner', cvs: 'nombre_sc', planned: 'entretien_prevu_sc', completed: 'entretien_realise_sc' },
  { label: 'Interne', enabled: 'interne', cvs: 'nombre_i', planned: 'entretien_prevu_i', completed: 'entretien_realise_i' },
  { label: 'Speed Recruiting', enabled: 'speed_recruting', cvs: 'nombre_sr', planned: 'entretien_prevu_sr', completed: 'entretien_realise_sr' },
  { label: 'Centre de formation', enabled: 'centre_formation', cvs: 'nombre_cf', planned: 'entretien_prevu_cf', completed: 'entretien_realise_cf' },
]

function formatDate(value) {
  if (!value) return '—'
  return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR')
}

function getRecruitmentStatus(process) {
  return process?.statut_recrutement || 'À démarrer'
}

function isDeadlineOverdue(process, today) {
  if (!process?.date_deadline || getRecruitmentStatus(process) === 'Annulé') return false
  if (getRecruitmentStatus(process) === 'Clôturé') {
    return Boolean(process.date_cloture && process.date_cloture > process.date_deadline)
  }
  return process.date_deadline < today
}

function wasClosedAfterDeadline(process) {
  return Boolean(
    process?.date_deadline
      && process?.date_cloture
      && getRecruitmentStatus(process) === 'Clôturé'
      && process.date_cloture > process.date_deadline,
  )
}

function getDeadlineLabel(process, today) {
  if (!process?.date_deadline) return 'Sans échéance'
  if (getRecruitmentStatus(process) === 'Annulé') return 'Non applicable'
  if (getRecruitmentStatus(process) === 'Clôturé' && !process.date_cloture) return 'À vérifier'
  if (isDeadlineOverdue(process, today)) return 'Dépassé'
  return getRecruitmentStatus(process) === 'Clôturé' ? 'Respecté' : 'Dans les délais'
}

function getChartLabel(row, groupBy) {
  if (groupBy === 'niveau') return row.niveau?.trim() || 'Niveau non renseigné'

  const [year, month] = (row.date_demande || '').split('-').map(Number)
  if (!year || !month) return 'Date non renseignée'

  return new Intl.DateTimeFormat('fr-FR', { month: 'short', year: 'numeric' })
    .format(new Date(year, month - 1, 1))
}

function RecruitmentChart({ data, metric, groupBy }) {
  const chartHeight = 280
  const topPadding = 24
  const bottomPadding = 62
  const leftPadding = 48
  const rightPadding = 20
  const plotHeight = chartHeight - topPadding - bottomPadding
  const chartWidth = Math.max(760, data.length * 100 + leftPadding + rightPadding)
  const plotWidth = chartWidth - leftPadding - rightPadding
  const maxValue = Math.max(1, ...data.map((item) => item.value))
  const tickStep = Math.max(1, Math.ceil(maxValue / 4))
  const maxTick = Math.ceil(maxValue / tickStep) * tickStep
  const barWidth = Math.min(82, plotWidth / Math.max(data.length, 1) * 0.62)

  return (
    <div className="recruitment-chart-scroll">
      {data.length ? (
        <svg
          className="recruitment-chart"
          width={chartWidth}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          role="img"
          aria-label={`${metric === 'fprs' ? 'Nombre de FPR' : 'Nombre de personnes à recruter'} par ${groupBy === 'mois' ? 'mois' : 'niveau'}`}
        >
          <defs><linearGradient id="recruitment-bar-gradient" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#18ad92"/><stop offset="100%" stopColor="#075c50"/></linearGradient></defs>
          {Array.from({ length: maxTick / tickStep + 1 }, (_, index) => {
            const value = index * tickStep
            const y = topPadding + plotHeight - (value / maxTick) * plotHeight
            return (
              <g key={value}>
                <line
                  x1={leftPadding}
                  x2={chartWidth - rightPadding}
                  y1={y}
                  y2={y}
                  className="recruitment-chart-gridline"
                />
                <text x={leftPadding - 10} y={y + 4} textAnchor="end" className="recruitment-chart-tick">
                  {value}
                </text>
              </g>
            )
          })}
          {data.map((item, index) => {
            const slotWidth = plotWidth / data.length
            const x = leftPadding + index * slotWidth + (slotWidth - barWidth) / 2
            const barHeight = (item.value / maxTick) * plotHeight
            const y = topPadding + plotHeight - barHeight
            return (
              <g key={item.label}>
                <title>{item.label} : {item.value}</title>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx="9"
                  className="recruitment-chart-bar"
                />
                <text
                  x={x + barWidth / 2}
                  y={Math.max(topPadding + 12, y - 7)}
                  textAnchor="middle"
                  className="recruitment-chart-value"
                >
                  {item.value}
                </text>
                <text
                  transform={`translate(${x + barWidth / 2}, ${topPadding + plotHeight + 15}) rotate(0)`}
                  textAnchor="middle"
                  className="recruitment-chart-label"
                >
                  {item.label}
                </text>
              </g>
            )
          })}
        </svg>
      ) : (
        <p className="recruitment-chart-empty">Aucune donnée à afficher pour les filtres sélectionnés.</p>
      )}
    </div>
  )
}

function escapeXml(value) {
  return String(value ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

function excelColumnName(columnNumber) {
  let value = columnNumber
  let name = ''
  while (value > 0) {
    value -= 1
    name = String.fromCharCode(65 + (value % 26)) + name
    value = Math.floor(value / 26)
  }
  return name
}

function excelDateSerial(value) {
  const [year, month, day] = value.split('-').map(Number)
  return Math.round(
    (Date.UTC(year, month - 1, day) - Date.UTC(1899, 11, 30)) / 86400000,
  )
}

function createWorksheetXml(headers, rows) {
  const allRows = [headers, ...rows]
  const sheetRows = allRows.map((row, rowIndex) => {
    const cells = row.map((value, columnIndex) => {
      const cellReference = `${excelColumnName(columnIndex + 1)}${rowIndex + 1}`
      const dateColumn = [
        'Date de demande',
        'Date d’embauche prévue',
        'Date deadline',
        'Date de clôture',
        'Date d’annulation',
      ].includes(headers[columnIndex])
      if (rowIndex > 0 && dateColumn && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return `<c r="${cellReference}" s="2"><v>${excelDateSerial(value)}</v></c>`
      }
      if (typeof value === 'number' && Number.isFinite(value)) {
        return `<c r="${cellReference}"${rowIndex === 0 ? ' s="1"' : ''}><v>${value}</v></c>`
      }
      const text = escapeXml(value)
      return `<c r="${cellReference}" t="inlineStr"${rowIndex === 0 ? ' s="1"' : ''}><is><t xml:space="preserve">${text}</t></is></c>`
    }).join('')
    return `<row r="${rowIndex + 1}">${cells}</row>`
  }).join('')
  const lastColumn = excelColumnName(headers.length)
  const lastRow = allRows.length

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${lastColumn}${lastRow}"/></worksheet>`
}

function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function concatenateBytes(chunks) {
  const totalLength = chunks.reduce((total, chunk) => total + chunk.length, 0)
  const result = new Uint8Array(totalLength)
  let offset = 0
  for (const chunk of chunks) {
    result.set(chunk, offset)
    offset += chunk.length
  }
  return result
}

function createXlsxBlob(columns, rows) {
  const encoder = new TextEncoder()
  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Recrutements" sheetId="1" r:id="rId1"/></sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF218F82"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>'],
    ['xl/worksheets/sheet1.xml', createWorksheetXml(
      columns.map(([label]) => label),
      rows.map((row) => columns.map(([, getValue]) => getValue(row) ?? '')),
    )],
  ].map(([name, content]) => ({
    name: encoder.encode(name),
    bytes: encoder.encode(content),
  }))

  const localEntries = []
  const centralEntries = []
  let localOffset = 0

  for (const file of files) {
    const checksum = crc32(file.bytes)
    const localHeader = new Uint8Array(30 + file.name.length)
    const localView = new DataView(localHeader.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(6, 0, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, 0, true)
    localView.setUint16(12, 33, true)
    localView.setUint32(14, checksum, true)
    localView.setUint32(18, file.bytes.length, true)
    localView.setUint32(22, file.bytes.length, true)
    localView.setUint16(26, file.name.length, true)
    localView.setUint16(28, 0, true)
    localHeader.set(file.name, 30)
    localEntries.push(localHeader, file.bytes)

    const centralHeader = new Uint8Array(46 + file.name.length)
    const centralView = new DataView(centralHeader.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, 0, true)
    centralView.setUint16(14, 33, true)
    centralView.setUint32(16, checksum, true)
    centralView.setUint32(20, file.bytes.length, true)
    centralView.setUint32(24, file.bytes.length, true)
    centralView.setUint16(28, file.name.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, localOffset, true)
    centralHeader.set(file.name, 46)
    centralEntries.push(centralHeader)

    localOffset += localHeader.length + file.bytes.length
  }

  const centralDirectory = concatenateBytes(centralEntries)
  const endRecord = new Uint8Array(22)
  const endView = new DataView(endRecord.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(4, 0, true)
  endView.setUint16(6, 0, true)
  endView.setUint16(8, files.length, true)
  endView.setUint16(10, files.length, true)
  endView.setUint32(12, centralDirectory.length, true)
  endView.setUint32(16, localOffset, true)
  endView.setUint16(20, 0, true)

  const archive = concatenateBytes([...localEntries, centralDirectory, endRecord])
  return new Blob([archive], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

function DashboardRecrutement({
  fprs,
  recruitmentByName,
  onOpenDetail,
  isLoading,
  error,
  onRetry,
}) {
  const [extraFilters, setExtraFilters] = useState({pole:'',fonction:'',contrat:'',echeance:'',statut:''})
  const [page, setPage] = useState(1)
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [selectedFprName, setSelectedFprName] = useState('')
  const [chartMetric, setChartMetric] = useState('fprs')
  const [chartGroupBy, setChartGroupBy] = useState('mois')
  const currentDate = new Date()
  const today = [
    currentDate.getFullYear(),
    String(currentDate.getMonth() + 1).padStart(2, '0'),
    String(currentDate.getDate()).padStart(2, '0'),
  ].join('-')

  const rows = useMemo(
    () => fprs.map((fpr) => ({
      ...fpr,
      process: recruitmentByName.get(fpr.nom_fpr),
    })),
    [fprs, recruitmentByName],
  )
  const filteredRows = useMemo(
    () => rows.filter(({ date_demande, nom_fpr, pole, fonction, statut, process }) =>
      (!extraFilters.pole || pole === extraFilters.pole) &&
      (!extraFilters.fonction || fonction === extraFilters.fonction) &&
      (!extraFilters.contrat || statut === extraFilters.contrat) &&
      (!extraFilters.echeance || getDeadlineLabel(process,today) === extraFilters.echeance) &&
      (!extraFilters.statut || getRecruitmentStatus(process) === extraFilters.statut) &&
      (!selectedFprName || nom_fpr === selectedFprName) &&
      (!dateFrom || date_demande >= dateFrom) &&
      (!dateTo || date_demande <= dateTo),
    ),
    [dateFrom, dateTo, rows, selectedFprName, extraFilters, today],
  )
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / 10))
  const currentPage = Math.min(page, pageCount)
  const pageRows = filteredRows.slice((currentPage - 1) * 10, currentPage * 10)
  const chartData = useMemo(() => {
    const groups = new Map()
    for (const row of filteredRows) {
      const label = getChartLabel(row, chartGroupBy)
      const group = groups.get(label) || { label, value: 0, sortKey: label }
      group.value += chartMetric === 'fprs' ? 1 : row.nombre_a_recruter || 0
      if (chartGroupBy === 'mois' && row.date_demande) group.sortKey = row.date_demande.slice(0, 7)
      groups.set(label, group)
    }

    return [...groups.values()].sort((first, second) =>
      chartGroupBy === 'mois'
        ? first.sortKey.localeCompare(second.sortKey)
        : second.value - first.value || first.label.localeCompare(second.label, 'fr'),
    )
  }, [chartGroupBy, chartMetric, filteredRows])

  const metrics = useMemo(() => {
    const processes = filteredRows.map(({ process }) => process)
    const open = processes.filter((process) =>
      !['Clôturé', 'Annulé'].includes(getRecruitmentStatus(process)),
    )
    const overdue = processes.filter(wasClosedAfterDeadline).length
    const respected = processes.filter((process) =>
      process?.date_deadline
      && process?.date_cloture
      && getRecruitmentStatus(process) === 'Clôturé'
      && process.date_cloture <= process.date_deadline,
    ).length

    return {
      total: filteredRows.length,
      open: open.length,
      inProgress: processes.filter((process) => getRecruitmentStatus(process) === 'En cours').length,
      closed: processes.filter((process) => getRecruitmentStatus(process) === 'Clôturé').length,
      cancelled: processes.filter((process) => getRecruitmentStatus(process) === 'Annulé').length,
      overdue,
      respected,
      cvs: processes.reduce((total, process) => total + (process?.total_cv || 0), 0),
    }
  }, [filteredRows])

  function downloadXlsx() {
    const columns = [
      ['FPR', (row) => row.nom_fpr],
      ['Date de demande', (row) => row.date_demande],
      ['Demandeur', (row) => row.demandeur],
      ['Date d’embauche prévue', (row) => row.date_embauche],
      ['Pôle', (row) => row.pole],
      ['Fonction', (row) => row.fonction],
      ['Statut FPR', (row) => row.statut],
      ['Niveau', (row) => row.niveau],
      ['Nombre à recruter', (row) => row.nombre_a_recruter],
      ['Type de recrutement', (row) => row.type_de_recrutement],
      ['Raison du recrutement', (row) => row.raison_recrutement],
      ['Statut recrutement', (row) => getRecruitmentStatus(row.process)],
      ['Étape', (row) => row.process?.phasing],
      ['Durée réelle (jours)', (row) => row.process?.duree_reel],
      ['Date deadline', (row) => row.process?.date_deadline],
      ['État du délai', (row) => getDeadlineLabel(row.process, today)],
      ['Date de clôture', (row) => row.process?.date_cloture],
      ['Date d’annulation', (row) => row.process?.date_annulation],
      ['Commentaire d’annulation', (row) => row.process?.commentaire_annulation],
      ['CV total', (row) => row.process?.total_cv || 0],
      ...recruitmentChannels.flatMap((channel) => [
        [`Canal ${channel.label}`, (row) => row.process?.[channel.enabled] ? 'Oui' : 'Non'],
        [`CV ${channel.label}`, (row) => row.process?.[channel.cvs] || 0],
        [`Entretiens prévus ${channel.label}`, (row) => row.process?.[channel.planned] || 0],
        [`Entretiens réalisés ${channel.label}`, (row) => row.process?.[channel.completed] || 0],
      ]),
      ['Commentaires', (row) => row.process?.commentaires],
    ]
    const blob = createXlsxBlob(columns, filteredRows)
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    const selectedFprSuffix = selectedFprName
      ? `-${selectedFprName.replace(/[^a-zA-Z0-9_-]/g, '_')}`
      : ''
    link.download = `recrutements${selectedFprSuffix}${dateFrom ? `-${dateFrom}` : ''}${dateTo ? `-${dateTo}` : ''}.xlsx`
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="recruitment-dashboard" aria-label="Tableau de bord des recrutements">
      <div className="recruitment-dashboard-heading">
        <div>
          <h2>Vue d’ensemble</h2>
          <p>Suivez les recrutements, leur échéance et les candidatures reçues.</p>
        </div>
        <button type="button" className="recruitment-export-button" onClick={downloadXlsx} disabled={!filteredRows.length}>
          <span aria-hidden="true">↓</span> Télécharger Excel (.xlsx)
        </button>
      </div>

      <div className="recruitment-dashboard-filters">
        <label className="recruitment-fpr-filter">
          <span>FPR</span>
          <select value={selectedFprName} onChange={(event) => { setSelectedFprName(event.target.value); setPage(1) }}>
            <option value="">Toutes les FPR</option>
            {fprs.map((fpr) => (
              <option key={fpr.id} value={fpr.nom_fpr}>{fpr.nom_fpr}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Date de demande — du</span>
          <input type="date" value={dateFrom} max={dateTo || undefined} onChange={(event) => { setDateFrom(event.target.value); setPage(1) }} />
        </label>
        <label>
          <span>Date de demande — au</span>
          <input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => { setDateTo(event.target.value); setPage(1) }} />
        </label>
        {[['pole','Pôle','pole'],['fonction','Fonction','fonction'],['contrat','Contrat / statut FPR','statut'],['echeance','Échéance',null],['statut','Statut recrutement',null]].map(([key,label,field]) => <label key={key}><span>{label}</span><select value={extraFilters[key]} onChange={event=>{setExtraFilters(prev=>({...prev,[key]:event.target.value}));setPage(1)}}><option value="">Tous</option>{[...new Set(rows.map(row=>field?row[field]:key==='echeance'?getDeadlineLabel(row.process,today):getRecruitmentStatus(row.process)).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'fr')).map(value=><option key={value} value={value}>{value}</option>)}</select></label>)}
        {(selectedFprName || dateFrom || dateTo || Object.values(extraFilters).some(Boolean)) && (
          <button type="button" className="recruitment-clear-filter" onClick={() => {
            setExtraFilters({pole:'',fonction:'',contrat:'',echeance:'',statut:''})
            setPage(1)
            setSelectedFprName('')
            setDateFrom('')
            setDateTo('')
          }}>
            Effacer les filtres
          </button>
        )}
        <span className="recruitment-filter-count">{filteredRows.length} FPR affichée{filteredRows.length > 1 ? 's' : ''}</span>
      </div>

      {error && (
        <div className="recruitment-dashboard-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onRetry}>Réessayer</button>
        </div>
      )}

      <div className="recruitment-metric-grid">
        <article className="recruitment-metric-card metric-total">
          <span>Nombre de FPR</span><strong>{metrics.total}</strong><small>selon les filtres sélectionnés</small>
        </article>
        <article className="recruitment-metric-card metric-open">
          <span>Ouvertes / à démarrer</span><strong>{metrics.open}</strong><small>hors recrutements clôturés ou annulés</small>
        </article>
        <article className="recruitment-metric-card metric-progress">
          <span>FPR en cours</span><strong>{metrics.inProgress}</strong><small>suivi démarré</small>
        </article>
        <article className="recruitment-metric-card metric-closed">
          <span>FPR clôturées</span><strong>{metrics.closed}</strong><small>embauche terminée</small>
        </article>
        <article className="recruitment-metric-card metric-cancelled">
          <span>FPR annulées</span><strong>{metrics.cancelled}</strong><small>recrutement annulé</small>
        </article>
        <article className="recruitment-metric-card metric-overdue">
          <span>FPR clôturées hors délai</span><strong>{metrics.overdue}</strong><small>date de clôture après la date deadline</small>
        </article>
        <article className="recruitment-metric-card metric-respected">
          <span>FPR clôturées dans le délai</span><strong>{metrics.respected}</strong><small>date de clôture avant ou à la date deadline</small>
        </article>
        <article className="recruitment-metric-card metric-cvs">
          <span>CV reçus</span><strong>{metrics.cvs}</strong><small>total des canaux activés</small>
        </article>
      </div>

      <section className="recruitment-chart-panel" aria-label="Graphiques des demandes FPR">
        <div className="recruitment-dashboard-table-heading recruitment-chart-heading">
          <div>
            <h3>Évolution des recrutements</h3>
            <p>Comparez les demandes ou les effectifs selon le mois de création ou le niveau.</p>
          </div>
          <div className="recruitment-chart-controls">
            <label>
              <span>Indicateur</span>
              <select value={chartMetric} onChange={(event) => setChartMetric(event.target.value)}>
                <option value="fprs">Nombre de FPR</option>
                <option value="personnes">Personnes à recruter</option>
              </select>
            </label>
            <label>
              <span>Regrouper par</span>
              <select value={chartGroupBy} onChange={(event) => setChartGroupBy(event.target.value)}>
                <option value="mois">Mois de création</option>
                <option value="niveau">Niveau</option>
              </select>
            </label>
          </div>
        </div>
        <RecruitmentChart data={chartData} metric={chartMetric} groupBy={chartGroupBy} />
      </section>

      <div className="recruitment-dashboard-table-wrap">
        <div className="recruitment-dashboard-table-heading">
          <div>
            <h3>Recrutements par FPR</h3>
            <p>Les recrutements ouverts, clôturés, annulés et à démarrer.</p>
          </div>
        </div>
        <div className="recruitment-dashboard-table-scroll">
          <table className="recruitment-dashboard-table">
            <thead>
              <tr>
                <th>FPR / Fonction</th>
                <th>Date de demande</th>
                <th>Statut</th>
                <th>Étape</th>
                <th>CV reçus</th>
                <th>Date deadline</th>
                <th>Échéance</th>
                <th aria-label="Consulter le détail" />
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row) => {
                const process = row.process
                const status = getRecruitmentStatus(process)
                const overdue = isDeadlineOverdue(process, today)
                const deadlineLabel = getDeadlineLabel(process, today)
                return (
                  <tr key={row.id}>
                    <td><strong>{row.nom_fpr}</strong><small>{row.fonction || 'Fonction à préciser'}</small></td>
                    <td>{formatDate(row.date_demande)}</td>
                    <td><span className={`dashboard-status status-${status === 'Clôturé' ? 'closed' : status === 'Annulé' ? 'cancelled' : status === 'En cours' ? 'progress' : 'pending'}`}>{status}</span></td>
                    <td>{process?.phasing || '—'}</td>
                    <td className="dashboard-number">{process?.total_cv || 0}</td>
                    <td>{formatDate(process?.date_deadline)}</td>
                    <td><span className={`dashboard-deadline ${overdue ? 'deadline-late' : ['Respecté', 'Dans les délais'].includes(deadlineLabel) ? 'deadline-ok' : 'deadline-none'}`}>{deadlineLabel}</span></td>
                    <td><button type="button" className="dashboard-detail-button" onClick={() => onOpenDetail(row.nom_fpr)}>Détail</button></td>
                  </tr>
                )
              })}
              {isLoading ? (
                <tr><td className="recruitment-dashboard-empty" colSpan="8">Chargement des données…</td></tr>
              ) : error ? (
                <tr><td className="recruitment-dashboard-empty" colSpan="8">Les données ne sont pas disponibles.</td></tr>
              ) : !filteredRows.length && (
                <tr><td className="recruitment-dashboard-empty" colSpan="8">Aucune FPR pour la période sélectionnée.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <nav className="recruitment-pagination" aria-label="Pagination des recrutements"><span>{filteredRows.length ? (currentPage-1)*10+1 : 0}–{Math.min(currentPage*10,filteredRows.length)} sur {filteredRows.length} FPR</span><div><button type="button" disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>‹ Précédent</button><strong aria-live="polite">{currentPage} / {pageCount}</strong><button type="button" disabled={currentPage===pageCount} onClick={()=>setPage(currentPage+1)}>Suivant ›</button></div></nav>
      </div>
    </section>
  )
}

export default DashboardRecrutement
