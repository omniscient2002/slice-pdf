import { KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'

/**
 * The one place sensors are configured, so every drag surface in the app
 * behaves the same and none of them quietly drops keyboard support.
 *
 * The keyboard sensor on its own is not enough: without
 * `sortableKeyboardCoordinates` passed to `DndContext`, arrow keys move the
 * drag overlay around the screen but the sortable list has no idea which item
 * should receive it, so the reorder silently does nothing. Both halves are
 * exported here so a new drag surface cannot get one without the other.
 */
export function useDndSensors() {
  return useSensors(
    // An 8px threshold so a click on a row's buttons still registers as a
    // click, and a drag only starts when the user actually means to drag.
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
}

export { sortableKeyboardCoordinates }
