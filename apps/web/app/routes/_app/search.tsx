import { createFileRoute, Outlet } from "@tanstack/react-router";
import { SearchScreen } from "@/components/search/SearchScreen";
import { searchPageSchema } from "@/components/search/search";
import { routeHead } from "@/presentation/head";

/**
 * P-11. The field and the filter are this route's, whose match one search
 * hands on to the next, so what is typed and the focus outlast a slow one.
 */
export const Route = createFileRoute("/_app/search")({
  staticData: { header: { kind: "top", title: "検索" } },
  // A chunk of its own would make it wait, as for `_timeline.tsx`.
  codeSplitGroupings: [],
  validateSearch: (search) => searchPageSchema.parse(search),
  head: ({ match }) =>
    routeHead(match, { title: "検索 — fog", path: "/search" }),
  component: SearchPage,
});

function SearchPage() {
  return (
    <SearchScreen search={Route.useSearch()}>
      <Outlet />
    </SearchScreen>
  );
}
