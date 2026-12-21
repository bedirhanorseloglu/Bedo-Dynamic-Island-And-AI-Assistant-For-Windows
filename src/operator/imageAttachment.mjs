const IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|bmp|gif)$/i;

export function isImageFileLike(file) {
  if (!file || typeof file !== 'object') return false;
  const mime = String(file.type || '').trim().toLowerCase();
  if (mime.startsWith('image/')) return true;
  const name = String(file.name || '').trim();
  return IMAGE_EXT_RE.test(name);
}

export function hasImageInFileList(fileList) {
  if (!fileList || typeof fileList.length !== 'number') return false;
  for (let i = 0; i < fileList.length; i += 1) {
    if (isImageFileLike(fileList[i])) return true;
  }
  return false;
}

export function fileToImageDataUrl(file, maxWidth = 1600) {
  return new Promise((resolve) => {
    if (!file || typeof FileReader === 'undefined') {
      resolve(null);
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => resolve(null);
    reader.onload = () => {
      const rawUrl = typeof reader.result === 'string' ? reader.result : null;
      if (!rawUrl || typeof Image === 'undefined' || typeof document === 'undefined') {
        resolve(rawUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawUrl);
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 0;
          const h = img.naturalHeight || img.height || 0;
          if (!w || !h || w <= maxWidth) {
            resolve(rawUrl);
            return;
          }
          const scale = maxWidth / w;
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        } catch {
          resolve(rawUrl);
        }
      };
      img.src = rawUrl;
    };
    try {
      reader.readAsDataURL(file);
    } catch {
      resolve(null);
    }
  });
}

export async function extractImageFromFileList(fileList, maxWidth = 1600) {
  if (!fileList || typeof fileList.length !== 'number') return null;
  for (let i = 0; i < fileList.length; i += 1) {
    const f = fileList[i];
    if (isImageFileLike(f)) {
      const dataUrl = await fileToImageDataUrl(f, maxWidth);
      if (dataUrl) return dataUrl;
    }
  }
  return null;
}

export async function extractImageFromClipboard(clipboardEvent, readNativeClipboardImageFn) {
  const cd = clipboardEvent?.clipboardData;
  if (cd) {
    const items = cd.items;
    if (items && typeof items.length === 'number') {
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item && String(item.type || '').toLowerCase().startsWith('image/')) {
          const blob = typeof item.getAsFile === 'function' ? item.getAsFile() : null;
          if (blob) {
            const dataUrl = await fileToImageDataUrl(blob);
            if (dataUrl) return dataUrl;
          }
        }
      }
    }
    if (cd.files && cd.files.length > 0) {
      const fromFiles = await extractImageFromFileList(cd.files);
      if (fromFiles) return fromFiles;
    }
    const pastedText = typeof cd.getData === 'function' ? String(cd.getData('text/plain') || '') : '';
    if (pastedText.trim()) {
      return null;
    }
  }

  if (typeof readNativeClipboardImageFn === 'function') {
    try {
      const res = await readNativeClipboardImageFn();
      if (res?.ok && res?.imageDataUrl) {
        return String(res.imageDataUrl);
      }
    } catch {}
  }
  return null;
}
