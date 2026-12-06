import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { moduleGroups } from '../data/modules';

export default function Footer({ onOpenAuth }: { onOpenAuth: () => void }) {
  return (
    <>
      <section className="closing-section" id="contact">
        <div className="closing-sun" />
        <div className="closing-content">
          <span className="closing-kicker"><span>✳</span> THE NEXT CHAPTER STARTS HERE</span>
          <h2>Make work work<br /><span>for you.</span></h2>
          <p>Bring your business together. Make space for what’s next.</p>
          <button className="button button-light" type="button" onClick={onOpenAuth}>Create your workspace <ArrowRight size={17} /></button>
          <span className="closing-aside">GOOD THINGS<br />ARE CONNECTED.</span>
        </div>
      </section>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <a className="wordmark" href="#home">
              <span className="brand-mark" aria-hidden="true"><span /><span /><span /><span /></span>
              <span>charvix<span className="wordmark-light">one</span></span>
            </a>
            <p>A little less busy.<br />A lot more business.</p>
            <button className="footer-contact" type="button" onClick={onOpenAuth}>Get started <ArrowUpRight size={14} /></button>
          </div>
          {moduleGroups.map((group) => (
            <div className="footer-column" key={group.name}>
              <h3>{group.name}</h3>
              {group.modules.slice(0, 4).map((name) => <a href="#modules" key={name}>{name}</a>)}
            </div>
          ))}
        </div>
        <div className="footer-bottom">
          <span>© {new Date().getFullYear()} Charvix One. Made for what’s next.</span>
          <div><span className="footer-privacy-note">Privacy-minded by design</span><a href="#home">Back to top ↑</a></div>
        </div>
      </footer>
    </>
  );
}
