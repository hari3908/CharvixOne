import { useEffect, useRef, useState } from 'react';
import { ArrowRight, MoveUpRight, X } from 'lucide-react';
import { moduleDetails, moduleGroups } from '../data/modules';

export default function ModuleOverview() {
  const [activeModule, setActiveModule] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!activeModule) return;

    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();

    return () => {
      if (dialog.open) dialog.close();
      window.requestAnimationFrame(() => {
        openerRef.current?.focus();
        openerRef.current = null;
      });
    };
  }, [activeModule]);

  const openModule = (name: string, opener: HTMLElement) => {
    openerRef.current = opener;
    setActiveModule(name);
  };
  const activeGroup = moduleGroups.find((group) => group.modules.includes(activeModule ?? ''));
  const activeDetail = activeModule ? moduleDetails[activeModule] : null;

  return (
    <section className="modules-section" id="modules">
      <div className="section-shell">
        <div className="section-heading">
          <div>
            <span className="section-kicker">A PLACE FOR EVERYTHING</span>
            <h2>Every part of your business.<br /><span>Finally on the same page.</span></h2>
          </div>
          <p>Start with what you need. Add more when you’re ready. It all works together from day one.</p>
        </div>
        <div className="module-grid">
          {moduleGroups.map((group, index) => (
            <article
              className={`module-card module-card-${group.accent} ${index === 0 ? 'module-card-featured' : ''}`}
              id={group.name.toLowerCase().replaceAll(' ', '-')}
              key={group.name}
            >
              <div className="module-card-top">
                <span className={`module-icon accent-${group.accent}`}><group.icon size={20} strokeWidth={1.8} /></span>
                <MoveUpRight size={17} className="module-open" />
              </div>
              <h3>{group.name}</h3>
              <p>{group.description}</p>
              <div className="module-list">
                {group.modules.map((name) => (
                  <span
                    className="module-pill"
                    key={name}
                    role="button"
                    tabIndex={0}
                    aria-label={`Explore ${name}`}
                    aria-haspopup="dialog"
                    onClick={(event) => openModule(name, event.currentTarget)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        openModule(name, event.currentTarget);
                      }
                    }}
                  >
                    {name}
                  </span>
                ))}
              </div>
            </article>
          ))}
          <div className="module-cta-card">
            <span className="cta-star">✳</span>
            <span className="section-kicker">YOUR BUSINESS, YOUR WAY</span>
            <h3>Only what you need.<br />Room for what’s next.</h3>
            <p>Every tool works better together. And getting started is refreshingly simple.</p>
            <a href="#contact">Find your fit <ArrowRight size={16} /></a>
            <span className="cta-decoration cta-decoration-one" />
            <span className="cta-decoration cta-decoration-two" />
          </div>
        </div>
        {activeModule && activeDetail && (
          <dialog
            ref={dialogRef}
            className="module-detail-dialog"
            aria-labelledby="module-detail-title"
            aria-describedby="module-detail-summary"
            onCancel={(event) => {
              event.preventDefault();
              setActiveModule(null);
            }}
            onClick={(event) => {
              if (event.target === event.currentTarget) setActiveModule(null);
            }}
          >
            <div className="module-detail-content">
              <div className="module-detail-heading">
                <span className="module-detail-eyebrow">{activeGroup?.name} / MODULE</span>
                <button
                  type="button"
                  className="module-detail-close"
                  aria-label="Close module details"
                  onClick={() => setActiveModule(null)}
                  autoFocus
                >
                  <X size={18} />
                </button>
              </div>
              <h2 className="module-detail-title" id="module-detail-title">{activeModule}</h2>
              <p className="module-detail-summary" id="module-detail-summary">{activeDetail.summary}</p>
              <p className="module-detail-copy">{activeDetail.detail}</p>
              <p className="module-detail-outcome">{activeDetail.outcome}</p>
            </div>
          </dialog>
        )}
        <div className="modules-footnote"><span className="footnote-dot" /> 30 tools. One beautifully connected platform. <a href="#contact">Let’s make it yours <ArrowRight size={13} /></a></div>
      </div>
    </section>
  );
}
