import { Box, Download, Goal, PenTool, FolderOpen, LayoutGrid, Redo2, ShieldCheck, Undo2, Users, FileUp } from 'lucide-react'

export default function TopBar({
  projectName, onRename, onBackToProjects, onOpenExport, onEditPanels, onEditRoster, onImportNpa,
  onUndo, onRedo, canUndo, canRedo, onOpenBackups, backupState, onOpenBoard3d, onOpenBoard2d, onOpenBoardGk,
}) {
  const bk = backupState?.kind || 'none'
  return (
    <header className="lm-topbar">
      <div className="lm-topbar-left">
        <button className="lm-icon-btn" title="Volver a analisis guardados" onClick={onBackToProjects}>
          <FolderOpen size={18} />
        </button>
        <input
          className="lm-topbar-name"
          value={projectName}
          onChange={(e) => onRename(e.target.value)}
        />
        <button className="lm-icon-btn" disabled={!canUndo} title="Deshacer la última acción con jugadas (Ctrl+Z)" onClick={onUndo}>
          <Undo2 size={17} />
        </button>
        <button className="lm-icon-btn" disabled={!canRedo} title="Rehacer (Ctrl+Mayús+Z)" onClick={onRedo}>
          <Redo2 size={17} />
        </button>
      </div>
      <div className="lm-topbar-right">
        <button className="lm-btn lm-btn-ghost" onClick={onImportNpa}>
          <FileUp size={16} /> NPA STATS
        </button>
        <button className="lm-btn lm-btn-ghost" onClick={onEditRoster}>
          <Users size={16} /> Jugadores
        </button>
        <button className="lm-btn lm-btn-ghost" onClick={onOpenBoardGk} title="Pizarra Porteros: plano de portería frontal y cenital, muñecos articulados, goles y paradas">
          <Goal size={16} /> Pizarra Porteros
        </button>
        <button className="lm-btn lm-btn-ghost" onClick={onOpenBoard2d} title="Pizarra 2D: fichas de varios estilos, flechas, zonas y muñecos articulados">
          <PenTool size={16} /> Pizarra 2D
        </button>
        <button className="lm-btn lm-btn-ghost" onClick={onOpenBoard3d} title="Pizarra táctica en 3D: pista a escala, sistemas, animación y vídeo">
          <Box size={16} /> Pizarra 3D
        </button>
        <button className="lm-btn lm-btn-ghost" onClick={onEditPanels}>
          <LayoutGrid size={16} /> Paneles
        </button>
        <button className="lm-btn lm-btn-ghost" onClick={onOpenBackups} title={backupState?.text || 'Copias de seguridad'}>
          <ShieldCheck size={16} /> Copias <span className={`lm-bk-dot lm-bk-${bk}`} />
        </button>
        <button className="lm-btn lm-btn-primary" onClick={onOpenExport}>
          <Download size={16} /> Exportar
        </button>
      </div>
    </header>
  )
}
