import { photo } from "@/lib/site";

/** A built photo by name (an editorial scene or a product's detail shot), or nothing while it is still to be made. */
export function Pic({
  name,
  sizes,
  alt = "",
  priority,
}: {
  name: string;
  sizes: string;
  alt?: string;
  priority?: boolean;
}) {
  const p = photo(name);
  if (!p) return null;
  return (
    <img
      src={p.src}
      srcSet={p.srcSet}
      sizes={sizes}
      width={p.width}
      height={p.height}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
    />
  );
}
