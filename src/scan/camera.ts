import { decode, type Decoded } from './decoder'

export type CameraError = 'insecure' | 'denied' | 'none' | 'busy' | 'interrupted' | 'failed'

export interface ScanHandlers {
  onCode(hit: Decoded, milliseconds: number): void
  onReady(info: { width: number; height: number; torch: boolean; zoom: { min: number; max: number } | null }): void
  onError(error: CameraError, detail: string): void
}

// Not yet part of the TypeScript DOM types.
interface CameraCapabilities extends MediaTrackCapabilities { torch?: boolean; zoom?: { min: number; max: number }; focusMode?: string[] }
type CameraConstraint = MediaTrackConstraintSet & { torch?: boolean; zoom?: number; focusMode?: string }

/** Runs the rear camera in the given video element and reports the first confirmed code. */
export class CameraScanner {
  private stream: MediaStream | null = null
  private active = false
  private generation = 0
  private readonly canvas = document.createElement('canvas')

  constructor(private readonly video: HTMLVideoElement, private readonly handlers: ScanHandlers) {}

  async start(): Promise<void> {
    if (this.active) return
    this.active = true
    const generation = ++this.generation
    if (!navigator.mediaDevices?.getUserMedia) return this.fail(window.isSecureContext ? 'failed' : 'insecure', 'getUserMedia fehlt')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
      })
      if (generation !== this.generation) return stream.getTracks().forEach((track) => track.stop())
      this.stream = stream
      this.video.srcObject = stream
      await this.video.play()
    } catch (error) {
      if (generation !== this.generation) return
      const name = error instanceof DOMException ? error.name : ''
      const kind = name === 'NotAllowedError' ? 'denied' : name === 'NotFoundError' ? 'none' : name === 'NotReadableError' ? 'busy' : 'failed'
      return this.fail(kind, `${name || 'Fehler'}: ${String((error as Error).message)}`)
    }
    const track = this.stream.getVideoTracks()[0]!
    // Only fires when the system ends the camera, not after our own stop().
    track.addEventListener('ended', () => { if (generation === this.generation) this.fail('interrupted', 'Kamera vom System beendet') })
    const capabilities = (track.getCapabilities?.() ?? {}) as CameraCapabilities
    if (capabilities.focusMode?.includes('continuous')) await this.apply({ focusMode: 'continuous' })
    if (generation !== this.generation) return
    this.handlers.onReady({
      width: this.video.videoWidth, height: this.video.videoHeight,
      torch: capabilities.torch === true,
      zoom: capabilities.zoom && capabilities.zoom.max > capabilities.zoom.min ? capabilities.zoom : null,
    })
    void this.loop(generation)
  }

  stop(): void {
    this.active = false
    this.generation++
    this.stream?.getTracks().forEach((track) => track.stop())
    this.stream = null
    this.video.srcObject = null
  }

  async apply(constraint: CameraConstraint): Promise<void> {
    try {
      await this.stream?.getVideoTracks()[0]?.applyConstraints({ advanced: [constraint] })
    } catch { /* Optional camera features may be refused; scanning works without them. */ }
  }

  private fail(error: CameraError, detail: string): void {
    this.stop()
    this.handlers.onError(error, detail)
  }

  private async loop(generation: number): Promise<void> {
    const startedAt = performance.now()
    let previous = ''
    let frame = 0
    while (generation === this.generation) {
      const image = this.grab(frame++ % 3 === 2)
      try {
        const hit = image && (await decode(image))
        if (generation !== this.generation) return
        // A misread can pass the check digit by chance, so two reads must agree.
        if (hit && hit.key === previous) {
          this.stop()
          return this.handlers.onCode(hit, Math.round(performance.now() - startedAt))
        }
        if (hit) previous = hit.key
      } catch (error) {
        if (generation === this.generation) this.fail('failed', `Scanner: ${String(error)}`)
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
  }

  /** Mostly the centre at full resolution (small codes), regularly the whole frame (large codes). */
  private grab(whole: boolean): ImageData | null {
    const { videoWidth: width, videoHeight: height } = this.video
    if (!width || !height || this.video.readyState < 2) return null
    const cropWidth = whole ? width : Math.min(width, Math.max(1080, width * 0.6))
    const cropHeight = whole ? height : Math.min(height, Math.max(720, height * 0.5))
    const scale = Math.min(1, 1280 / Math.max(cropWidth, cropHeight))
    this.canvas.width = Math.round(cropWidth * scale)
    this.canvas.height = Math.round(cropHeight * scale)
    const context = this.canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(this.video, (width - cropWidth) / 2, (height - cropHeight) / 2, cropWidth, cropHeight, 0, 0, this.canvas.width, this.canvas.height)
    return context.getImageData(0, 0, this.canvas.width, this.canvas.height)
  }
}
