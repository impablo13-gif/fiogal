// Foto del jugador (la que trae NPA STATS) o, si no hay, su dorsal.
export default function PlayerAvatar({ player, size = 28 }) {
  if (!player) return null
  if (player.photo) {
    return <img className="lm-avatar" src={player.photo} alt={player.name} title={player.name} style={{ width: size, height: size }} />
  }
  return (
    <span className="lm-avatar lm-avatar-num" title={player.name} style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {player.number || (player.name || '?').slice(0, 1)}
    </span>
  )
}
