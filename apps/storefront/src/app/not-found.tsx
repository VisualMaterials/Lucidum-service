import { Contours } from "@/components/contours";

export default function NotFound() {
  return (
    <section className="relative overflow-hidden min-h-[60vh] grid items-center">
      <Contours seed="lost" cx={0.7} cy={0.5} className="absolute inset-0 w-full h-full opacity-60" />
      <div className="wrap relative">
        <h1 className="text-[2.5rem] md:text-[3.125rem]">Off the map.</h1>
        <p className="mt-3 text-[17px] text-ink-2">There's no page at this address.</p>
        <p className="mt-6 flex gap-6 text-[15px]">
          <a href="/" className="link">
            Back to the shop
          </a>
          <a href="/search" className="link">
            Search
          </a>
        </p>
      </div>
    </section>
  );
}
