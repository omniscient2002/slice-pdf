import { mascotController } from './MascotController'
import { useMascotStore } from './useMascotStore'
import type { MascotEmitOptions } from './types'

export { mascotController, useMascotStore }
export { isUiBusy } from './MascotController'
export { mascotConfig } from './mascot.config'
export { mascotEventBus } from './MascotEventBus'
export * from './types'

/**
 * Fire-and-forget API usable from anywhere (components, services, tests):
 *   mascot.emit({ event: 'FILE_UPLOADED', context: { count: 2 } })
 */
export const mascot = {
  emit: (options: MascotEmitOptions) => mascotController.emit(options),
  beginWork: () => mascotController.beginWork(),
  endWork: () => mascotController.endWork(),
  setProgress: (value: number | null) => mascotController.setProgress(value),
  reactToClick: () => mascotController.reactToClick(),
}

/** React hook for the mascot UI. */
export function useMascot() {
  return useMascotStore()
}
