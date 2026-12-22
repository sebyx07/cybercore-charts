import { Link } from 'react-router';

import ChartGallery from '../components/ChartGallery';
import { CHART_ROUTES } from '../routes';

function ChartIndex() {
  return (
    <article className="site-wrap site-page">
      <header className="site-page__header">
        <h1 className="site-page__title">Chart types</h1>
        <p className="site-page__lead">
          {CHART_ROUTES.length} charts, one API shape. Each page is a playground: change the
          options, edit the data, and copy the code in the form your project needs.
        </p>
      </header>
      <ChartGallery as="h2" />
      <p className="site-band__foot">
        <Link to="/gallery" className="site-more">
          See them doing real jobs in the gallery
        </Link>
      </p>
    </article>
  );
}

export default ChartIndex;
