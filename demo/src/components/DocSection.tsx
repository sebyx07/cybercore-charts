import type { ReactNode } from 'react';

interface DocSectionProps {
  /** Anchor, as listed in the page's `sections` in routes.ts. */
  id: string;
  title: string;
  children: ReactNode;
}

/** A named part of a documentation page. */
function DocSection({ id, title, children }: DocSectionProps) {
  return (
    <section className="site-section" id={id} aria-labelledby={`${id}-title`}>
      <h2 className="site-section__title" id={`${id}-title`}>
        {title}
      </h2>
      {children}
    </section>
  );
}

export default DocSection;
