import { createFileRoute, getRouteApi } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { renderServerComponent } from "@tanstack/react-start/rsc";
import { SearchLoad, SearchWaiting } from "@/components/search/SearchScreen";
import { searchPageSchema } from "@/components/search/search";
import { Deferred } from "@/components/ui/Deferred";
import { errorResponseMiddleware } from "@/presentation/errorResponseMiddleware";
import { markLoadFailed, unawaited } from "@/presentation/failedLoads";
import { reloadStateOf } from "@/presentation/reloadState";
import { streamingRouteOptions } from "@/presentation/streamingRoute";
import { validateInput } from "@/presentation/validator";

const renderSearch = createServerFn({ method: "GET" })
  .middleware([errorResponseMiddleware])
  .inputValidator(validateInput(searchPageSchema))
  .handler(async ({ data }) => {
    const { SearchFeed } = await import("@/components/search/SearchFeed");
    return { Search: renderServerComponent(<SearchFeed search={data} />) };
  });

const screen = getRouteApi("/_app/search");

/** P-11's results, which wait and change by themselves under the field. */
export const Route = createFileRoute("/_app/search/")({
  staleTime: import.meta.env.DEV ? 0 : Number.POSITIVE_INFINITY,
  ...streamingRouteOptions,
  loaderDeps: ({ search }) => search,
  // Not awaited, so that a slow or failed call waits and fails where the
  // results stand (`SearchLoad`) and not in place of the whole screen.
  loader: ({ deps }) => {
    const Search = renderSearch({ data: deps }).then(({ Search }) => Search);
    return unawaited({ Search, loadId: crypto.randomUUID() });
  },
  pendingComponent: () => <SearchWaiting keyword={screen.useSearch().q} />,
  component: SearchPage,
});

function SearchPage() {
  const load = Route.useLoaderData();
  const { Search, loadId } = load;
  const reloading = Route.useMatch({
    select: (match) => reloadStateOf(match).reloading === true,
  });
  return (
    <SearchLoad
      keyword={screen.useSearch().q}
      loadId={loadId}
      reloading={reloading}
      onFail={() => markLoadFailed(load)}
    >
      <Deferred promise={Search} />
    </SearchLoad>
  );
}
