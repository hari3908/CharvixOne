import { ArrowUpRight, Layers2, LockKeyhole, Waypoints } from 'lucide-react';

const benefits = [
  {
    icon: Waypoints,
    number: '01',
    title: 'Less switching. More doing.',
    description: 'Your data moves with you between teams and tools. No copying, no chasing, no “which version is this?”',
  },
  {
    icon: Layers2,
    number: '02',
    title: 'Fits the way you work.',
    description: 'Bring in the tools you need today. Add more when you’re ready. Your workspace grows with your ambition.',
  },
  {
    icon: LockKeyhole,
    number: '03',
    title: 'Your business stays yours.',
    description: 'Built with privacy in mind and designed around your workflows, your people, and your way of doing business.',
  },
];

export default function WhyCharvix() {
  return (
    <section className="why-section" id="why-charvix">
      <div className="section-shell why-layout">
        <div className="why-intro">
          <span className="section-kicker">A DIFFERENT KIND OF BUSINESS SOFTWARE</span>
          <h2>Good work shouldn’t feel like <span>work about work.</span></h2>
          <p>We think your tools should make the day feel lighter, your team feel closer, and big ideas feel a little more possible.</p>
          <a className="text-link" href="#contact">Meet your new workspace <ArrowUpRight size={15} /></a>
        </div>
        <div className="benefit-list">
          {benefits.map(({ icon: Icon, number, title, description }) => (
            <article className="benefit-row" key={number}>
              <span className="benefit-icon"><Icon size={20} strokeWidth={1.7} /></span>
              <span className="benefit-number">{number}</span>
              <div><h3>{title}</h3><p>{description}</p></div>
              <ArrowUpRight className="benefit-arrow" size={16} />
            </article>
          ))}
        </div>
      </div>
      <div className="quote-band">
        <span className="quote-mark">“</span>
        <p>It’s not about doing more things. It’s about making room for the things that matter.</p>
        <span className="quote-doodle">✳</span>
      </div>
    </section>
  );
}
