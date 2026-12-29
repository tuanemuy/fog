import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { SearchScreen } from "@/components/search/SearchScreen";
import { searchPageSchema } from "@/components/search/search";
import { Deferred } from "@/components/ui/Deferred";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { routeHead } from "@/presentation/head";
import { streamingRouteOptions } from "@/presentation/streamingRoute";
import { validateInput } from "@/presentation/validator";

const renderSearch = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .inputValidator(validateInput(searchPageSchema))
  .handler(async ({ data }) => {
    const { SearchFeed } = await import("@/components/search/SearchFeed");
    return { Search: renderServerComponent(<SearchFeed search={data} />) };
  });

/** P-11. */
export const Route = createFileRoute("/_app/search")({
  staticData: { header: { kind: "top", title: "検索" } },
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  validateSearch: (search) => searchPageSchema.parse(search),
  loaderDeps: ({ search }) => search,
  // Not awaited, so that a slow or failed call waits and fails where the
  // results stand (`SearchScreen`) and not in place of the whole screen.
  loader: ({ deps }) => {
    const Search = renderSearch({ data: deps }).then(({ Search }) => Search);
    // Its reader is the screen; one that has left by then reads it no more.
    Search.catch(() => {});
    return { Search, loadId: crypto.randomUUID() };
  },
  head: ({ match }) =>
    routeHead(match, { title: "検索 — fog", path: "/search" }),
  component: SearchPage,
});

function SearchPage() {
  const { Search, loadId } = Route.useLoaderData();
  return (
    <SearchScreen search={Route.useSearch()} loadId={loadId}>
      <Deferred promise={Search} />
    </SearchScreen>
  );
}
