import { useCallback } from 'react'
import { Capacitor } from '@capacitor/core'
import { Camera as CapacitorCamera } from '@capacitor/camera'
import { DocumentScanner, ResponseType, ScanDocumentResponseStatus } from '@capgo/capacitor-document-scanner'
import { usePdfStore } from '../store'

export interface ScanResult {
  images: string[] // data:image/jpeg;base64,...
  cancelled: boolean
  unsupported?: boolean
}

export function useDocumentScanner() {
  const requestConfirm = usePdfStore((s) => s.requestConfirm)

  const openSettings = useCallback(async () => {
    try {
      const pkg = 'com.likhith.slicepdf'
      if (Capacitor.getPlatform() === 'android') {
        // Try the Capacitor App plugin's openUrl if present, otherwise fall back to an Android intent URL.
        const appMod: any = await import('@capacitor/app')
        const appPlugin = appMod.App
        if (appPlugin && typeof appPlugin.openUrl === 'function') {
          await appPlugin.openUrl({ url: `android.settings.APPLICATION_DETAILS_SETTINGS?package=${pkg}` })
        } else {
          window.location.href = `intent://#Intent;action=android.settings.APPLICATION_DETAILS_SETTINGS;data=package:${pkg};end`
        }
      } else if (Capacitor.getPlatform() === 'ios') {
        const appMod: any = await import('@capacitor/app')
        const appPlugin = appMod.App
        if (appPlugin && typeof appPlugin.openUrl === 'function') {
          await appPlugin.openUrl({ url: 'app-settings:' })
        }
      }
    } catch (e) {
      console.error('Failed to open settings', e)
    }
  }, [])

  const scan = useCallback(async (maxDocuments = 24): Promise<ScanResult> => {
    if (!Capacitor.isNativePlatform()) {
      return { images: [], cancelled: true, unsupported: true }
    }

    const perm = await CapacitorCamera.checkPermissions()
    if (perm.camera !== 'granted') {
      const requested = await CapacitorCamera.requestPermissions()
      if (requested.camera !== 'granted') {
        requestConfirm({
          title: 'Camera access required',
          message: 'Camera permission is needed to scan documents. You can enable it in Settings.',
          confirmLabel: 'Open Settings',
          cancelLabel: 'Cancel',
          onConfirm: openSettings
        })
        return { images: [], cancelled: true }
      }
    }

    try {
      const { scannedImages, status } = await DocumentScanner.scanDocument({
        letUserAdjustCrop: true,
        maxNumDocuments: maxDocuments,
        responseType: ResponseType.Base64,
      })

      if (status === ScanDocumentResponseStatus.Success && scannedImages && scannedImages.length > 0) {
        return {
          images: scannedImages.map(base64 => `data:image/jpeg;base64,${base64}`),
          cancelled: false
        }
      }
      return { images: [], cancelled: true }
    } catch (e: any) {
      if (e?.message?.includes('cancel') || e?.message?.includes('Cancel')) {
        return { images: [], cancelled: true }
      }
      throw e
    }
  }, [requestConfirm, openSettings])

  return { scan }
}
