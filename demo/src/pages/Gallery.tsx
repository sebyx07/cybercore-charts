import { useMemo, useState } from 'react';

import { Link, useLocation, useNavigate } from 'react-router';

import AnyChart from '../components/AnyChart';
import CodeTabs from '../components/CodeTabs';
import LazyChart from '../components/LazyChart';
import Dialog from '../components/Dialog';
import { RECIPES } from '../data/recipes';
import { chartCodeTabs } from '../lib/chart-code';
import { CHART_ROUTES } from '../routes';

import type { Recipe } from '../data/recipes';
import type { ChartRoute, ChartSlug } from '../routes';

function routeOf(type: ChartSlug): ChartRoute {
  const route = CHART_ROUTES.find((candidate) => candidate.slug === type);
  if (!route) {
    throw new Error(`No route for chart type "${type}"`);
  }
  return route;
}

function chartOptions(recipe: Recipe): Record<string, unknown> {
  return { ...recipe.options, [recipe.dataKey ?? 'data']: recipe.data };
}

function RecipeDialog({ recipe, onClose }: { recipe: Recipe; onClose: () => void }) {
  const route = routeOf(recipe.type);
  const tabs = useMemo(
    () =>
      chartCodeTabs({
        type: route.slug,
        className: route.className,
        options: recipe.options,
        dataKey: recipe.dataKey ?? 'data',
        data: recipe.data,
        height: recipe.type === 'sparkline' ? null : recipe.height,
      }),
    [recipe, route]
  );

  return (
    <Dialog
      label={recipe.title}
      opener={`${recipe.id}-code`}
      className="site-dialog"
      onClose={onClose}
    >
      <div className="site-dialog__head">
        <h2 className="site-dialog__title">{recipe.title}</h2>
        <button type="button" className="cyber-btn cyber-btn--sm" onClick={onClose}>
          Close
        </button>
      </div>
      <div className="site-dialog__body">
        <p className="site-dialog__text">{recipe.text}</p>
        <div className="site-recipe__chart" style={{ height: recipe.height }}>
          <AnyChart type={recipe.type} options={chartOptions(recipe)} />
        </div>
        <CodeTabs label={`${recipe.title} code`} tabs={tabs} />
        <p>
          <Link to={route.path} className="site-more">
            {route.name} playground
          </Link>
        </p>
      </div>
    </Dialog>
  );
}

/** Opening and closing a recipe renames the address without moving the page. */
const IN_PLACE = { replace: true, state: { stay: true } };

/** Dense wall of ready-made charts. The hash names the open one, so each has a link. */
function Gallery() {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [type, setType] = useState<ChartSlug | null>(null);

  const open = RECIPES.find((recipe) => `#${recipe.id}` === hash);
  const shown = type ? RECIPES.filter((recipe) => recipe.type === type) : RECIPES;
  const used = CHART_ROUTES.filter((route) => RECIPES.some((recipe) => recipe.type === route.slug));

  return (
    <article className="site-wrap site-page">
      <header className="site-page__header">
        <h1 className="site-page__title">Gallery</h1>
        <p className="site-page__lead">
          {RECIPES.length} charts for jobs people really have. Open one for its code, in the form
          your project needs.
        </p>
      </header>

      <div className="site-chips" role="group" aria-label="Show chart type">
        <button
          type="button"
          className="site-chip"
          aria-pressed={type === null}
          onClick={() => setType(null)}
        >
          All
        </button>
        {used.map((route) => (
          <button
            key={route.slug}
            type="button"
            className="site-chip"
            aria-pressed={type === route.slug}
            onClick={() => setType(route.slug)}
          >
            {route.name}
          </button>
        ))}
      </div>

      <ul className="site-wall" data-filtered={type !== null}>
        {shown.map((recipe) => (
          <li
            key={recipe.id}
            id={recipe.id}
            className={recipe.wide ? 'site-recipe site-recipe--wide' : 'site-recipe'}
          >
            <div className="site-recipe__head">
              <h2 className="site-recipe__title">{recipe.title}</h2>
              <button
                id={`${recipe.id}-code`}
                type="button"
                className="cyber-btn cyber-btn--sm"
                aria-label={`Code for ${recipe.title}`}
                aria-haspopup="dialog"
                onClick={() => void navigate(`#${recipe.id}`, IN_PLACE)}
              >
                Code
              </button>
            </div>
            <p className="site-recipe__text">{recipe.text}</p>
            <div className="site-recipe__chart" style={{ height: recipe.height }}>
              <LazyChart type={recipe.type} options={chartOptions(recipe)} />
            </div>
          </li>
        ))}
      </ul>

      {open ? (
        <RecipeDialog
          key={open.id}
          recipe={open}
          onClose={() => void navigate({ hash: '' }, IN_PLACE)}
        />
      ) : null}
    </article>
  );
}

export default Gallery;
