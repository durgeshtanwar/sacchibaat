import Cropper from 'cropperjs';

export type AspectPreset = '16:9' | '1200x630' | '1:1' | '9:16' | 'free';

export const ASPECT_RATIO_MAP: Record<AspectPreset, number> = {
  '16:9': 16 / 9,
  '1200x630': 1200 / 630,
  '1:1': 1,
  '9:16': 9 / 16,
  free: NaN,
};

export interface ImageEditorState {
  brightness: number; // 80 - 130
  contrast: number;   // 80 - 130
  zoom: number;       // 0.5 - 3
}

export interface EditedExportResult {
  file: File;
  width: number;
  height: number;
  sizeBytes: number;
}

export function withCorsQueryParam(url: string): string {
  try {
    const u = new URL(url, window.location.origin);
    if (!u.searchParams.has('cors')) {
      u.searchParams.set('cors', '1');
    }
    return u.toString();
  } catch {
    return url.includes('?') ? `${url}&cors=1` : `${url}?cors=1`;
  }
}

export function buildEditedFilename(originalName: string): string {
  const cleaned = String(originalName || 'image')
    .split('/')
    .pop() || 'image';
  const base = cleaned
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'image';
  return `${base}-edited-${Date.now()}.webp`;
}

export class NewsroomImageEditor {
  private cropper: Cropper | null = null;
  private imageEl: HTMLImageElement | null = null;
  private lastZoom = 1;
  public state: ImageEditorState = { brightness: 100, contrast: 100, zoom: 1 };

  mount(container: HTMLElement, src: string, isRemoteUrl: boolean, preset: AspectPreset = '16:9'): void {
    this.destroy();
    container.innerHTML = '';

    const img = document.createElement('img');
    img.alt = 'Image to edit';
    img.style.maxWidth = '100%';
    img.style.display = 'block';
    if (isRemoteUrl) {
      img.crossOrigin = 'anonymous';
      img.src = withCorsQueryParam(src);
    } else {
      img.src = src;
    }
    container.appendChild(img);
    this.imageEl = img;
    this.lastZoom = 1;
    this.state = { brightness: 100, contrast: 100, zoom: 1 };

    this.cropper = new Cropper(img, {
      container,
      template: `
        <cropper-canvas background style="width:100%;height:100%;min-height:280px;">
          <cropper-image rotatable scalable translatable></cropper-image>
          <cropper-shade hidden></cropper-shade>
          <cropper-handle action="select" plain></cropper-handle>
          <cropper-selection initial-coverage="0.9" movable resizable>
            <cropper-grid role="grid" covered></cropper-grid>
            <cropper-crosshair centered></cropper-crosshair>
            <cropper-handle action="move" theme-color="rgba(255,255,255,0.25)"></cropper-handle>
            <cropper-handle action="n-resize"></cropper-handle>
            <cropper-handle action="e-resize"></cropper-handle>
            <cropper-handle action="s-resize"></cropper-handle>
            <cropper-handle action="w-resize"></cropper-handle>
            <cropper-handle action="ne-resize"></cropper-handle>
            <cropper-handle action="nw-resize"></cropper-handle>
            <cropper-handle action="se-resize"></cropper-handle>
            <cropper-handle action="sw-resize"></cropper-handle>
          </cropper-selection>
        </cropper-canvas>
      `,
    });

    const cropperImg = this.cropper.getCropperImage();
    if (cropperImg && isRemoteUrl) {
      cropperImg.crossorigin = 'anonymous';
    }
    this.setAspectRatio(preset);
    this.applyFilterPreview();
  }

  setAspectRatio(preset: AspectPreset): void {
    const sel = this.cropper?.getCropperSelection();
    if (!sel) return;
    const ratio = ASPECT_RATIO_MAP[preset];
    sel.aspectRatio = Number.isNaN(ratio) ? NaN : ratio;
    if (typeof (sel as any).$center === 'function') {
      (sel as any).$center('contain');
    }
  }

  rotate(deg: number): void {
    const img = this.cropper?.getCropperImage();
    if (!img) return;
    img.$rotate(`${deg}deg`);
  }

  flipHorizontal(): void {
    const img = this.cropper?.getCropperImage();
    if (!img) return;
    img.$scale(-1, 1);
  }

  flipVertical(): void {
    const img = this.cropper?.getCropperImage();
    if (!img) return;
    img.$scale(1, -1);
  }

  setZoom(nextZoom: number): void {
    const img = this.cropper?.getCropperImage();
    if (!img) return;
    const clamped = Math.max(0.5, Math.min(3, nextZoom));
    const delta = clamped - this.lastZoom;
    if (Math.abs(delta) > 0.001) {
      img.$zoom(delta);
      this.lastZoom = clamped;
      this.state.zoom = clamped;
    }
  }

  setFilters(brightness: number, contrast: number): void {
    this.state.brightness = Math.max(80, Math.min(130, brightness));
    this.state.contrast = Math.max(80, Math.min(130, contrast));
    this.applyFilterPreview();
  }

  private applyFilterPreview(): void {
    const cropperImg = this.cropper?.getCropperImage() as HTMLElement | null | undefined;
    if (cropperImg) {
      cropperImg.style.filter = `brightness(${this.state.brightness}%) contrast(${this.state.contrast}%)`;
    }
  }

  reset(preset: AspectPreset = '16:9'): void {
    const img = this.cropper?.getCropperImage();
    const sel = this.cropper?.getCropperSelection();
    if (img) {
      img.$resetTransform();
      if (typeof (img as any).$center === 'function') (img as any).$center('contain');
    }
    if (sel) {
      sel.$reset();
    }
    this.lastZoom = 1;
    this.state = { brightness: 100, contrast: 100, zoom: 1 };
    this.setAspectRatio(preset);
    this.applyFilterPreview();
  }

  async exportWebP(originalName: string): Promise<EditedExportResult> {
    const sel = this.cropper?.getCropperSelection();
    if (!sel) {
      throw new Error('Image cropper is not ready yet.');
    }

    let rawCanvas: HTMLCanvasElement;
    try {
      rawCanvas = await sel.$toCanvas({
        beforeDraw: (ctx) => {
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
        },
      });
    } catch (err: any) {
      if (err?.name === 'SecurityError' || /tainted|cross-origin|cors/i.test(String(err?.message || ''))) {
        throw new Error(
          'CORS blocked exporting this existing R2 image. Enable CORS (GET/HEAD) on the R2 bucket or download & re-upload the image.'
        );
      }
      throw new Error(err?.message || 'Could not export cropped image.');
    }

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(rawCanvas.width, rawCanvas.height, 1));
    const targetW = Math.max(1, Math.round(rawCanvas.width * scale));
    const targetH = Math.max(1, Math.round(rawCanvas.height * scale));

    const outCanvas = document.createElement('canvas');
    outCanvas.width = targetW;
    outCanvas.height = targetH;
    const ctx = outCanvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context is unavailable.');

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.filter = `brightness(${this.state.brightness}%) contrast(${this.state.contrast}%)`;
    ctx.drawImage(rawCanvas, 0, 0, targetW, targetH);

    let blob: Blob | null = null;
    try {
      blob = await new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob((b) => resolve(b), 'image/webp', 0.85)
      );
    } catch (err: any) {
      if (err?.name === 'SecurityError') {
        throw new Error(
          'CORS blocked canvas export for this existing R2 image. Check bucket CORS headers and retry.'
        );
      }
      throw err;
    }

    if (!blob) {
      throw new Error('Failed to encode WebP image.');
    }

    const file = new File([blob], buildEditedFilename(originalName), {
      type: 'image/webp',
    });

    return { file, width: targetW, height: targetH, sizeBytes: file.size };
  }

  destroy(): void {
    if (this.cropper) {
      try {
        this.cropper.destroy();
      } catch {}
      this.cropper = null;
    }
    this.imageEl = null;
  }
}
