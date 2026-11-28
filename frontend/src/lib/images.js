const managed = /^\/uploads\/(about|course-images|tab-images|avatars)\/[a-f0-9-]{36}\.(jpg|png|webp)$/;
export function imageSources(src, width = 960) {
  if (typeof src !== 'string' || !managed.test(src)) return { src };
  return { src: `${src}?w=${width}&format=webp`,
    srcSet: [320, 640, 960, 1280, 1600].map(size => `${src}?w=${size}&format=webp ${size}w`).join(', ') };
}
