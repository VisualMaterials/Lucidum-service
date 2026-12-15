// 404 (spec §4.4.16): a full-bleed landscape, one line and a search field.
// The landscape is E11: a stile into fog, with its calm centre behind the line.
import { editorialPhoto, editorialSrc, editorialSrcSet } from "@/lib/catalog";

export default function NotFound() {
  const scene = editorialPhoto("E11");
  return (
    <section className="lost" aria-labelledby="lost-h">
      {scene && (
        <img
          className="lost-img"
          src={editorialSrc(scene)}
          srcSet={editorialSrcSet(scene)}
          sizes="100vw"
          width={scene.w}
          height={scene.h}
          alt=""
          // Lazy, not high priority: Next serialises the not-found boundary into every page, and an eager image here is
          // preloaded on all of them.
          loading="lazy"
          decoding="async"
        />
      )}
      <div className="lost-text wrap">
        <h1 id="lost-h">Off the map. There's no page at this address.</h1>
        <search className="lost-search">
          <form action="/search" method="get">
            <label htmlFor="lost-q" className="sr-only">
              Search the store
            </label>
            <input id="lost-q" name="q" type="search" placeholder="Search the store" autoComplete="off" />
            <button type="submit">Search</button>
          </form>
        </search>
        <a href="/" className="lost-home quiet">
          Back to the shop
        </a>
      </div>
    </section>
  );
}
