import { useRef } from 'react'

// Barra para redimensionar arrastrando. `axis` 'x' (separa columnas) o 'y' (separa filas).
// onResize(delta) recibe el desplazamiento TOTAL desde que se empezo a arrastrar (px);
// onEnd() al soltar; doble clic = onReset.
export default function Splitter({ axis = 'x', onStart, onResize, onEnd, onReset, title }) {
  const ref = useRef(null)
  function down(e) {
    e.preventDefault()
    const start = axis === 'x' ? e.clientX : e.clientY
    onStart?.()
    ref.current.setPointerCapture(e.pointerId)
    document.body.classList.add(axis === 'x' ? 'lm-resizing-x' : 'lm-resizing-y')
    const move = (ev) => onResize((axis === 'x' ? ev.clientX : ev.clientY) - start)
    const up = (ev) => {
      ref.current?.releasePointerCapture?.(ev.pointerId)
      ref.current?.removeEventListener('pointermove', move)
      ref.current?.removeEventListener('pointerup', up)
      document.body.classList.remove('lm-resizing-x', 'lm-resizing-y')
      onEnd?.()
    }
    ref.current.addEventListener('pointermove', move)
    ref.current.addEventListener('pointerup', up)
  }
  return (
    <div
      ref={ref}
      className={`lm-splitter lm-splitter-${axis}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      title={title || 'Arrastra para cambiar el tamaño (doble clic: restablecer)'}
      onPointerDown={down}
      onDoubleClick={onReset}
    />
  )
}
