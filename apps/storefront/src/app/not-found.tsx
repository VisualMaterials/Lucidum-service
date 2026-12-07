// 404 (spec §4.4.16): a full-bleed landscape, one line and a search field.
// The landscape is the Bothy 2 field photograph until the editorial set (E11) arrives.
import { scenePhoto } from "@/lib/catalog";

const SCENE_ID = "nf-010";

export default function NotFound() {
  const scene = scenePhoto(SCENE_ID);
  return (
    <section className="lost" aria-labelledby="lost-h">
      {scene && (
        <img
          className="lost-img"
          src={`/photos/${SCENE_ID}/scene-${scene.widths.at(-1)}.webp`}
          srcSet={scene.widths.map((w) => `/photos/${SCENE_ID}/scene-${w}.webp ${w}w`).join(", ")}
          sizes="100vw"
          width={scene.w}
          height={scene.h}
          alt=""
          fetchPriority="high"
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
