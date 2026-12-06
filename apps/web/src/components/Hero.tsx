import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  Command,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';

function DashboardPreview() {
  return (
    <div className="dashboard-scene" aria-label="Preview of the Charvix One business dashboard">
      <div className="scene-orbit orbit-one" />
      <div className="scene-orbit orbit-two" />
      <div className="floating-note note-top">
        <span className="note-icon note-icon-green"><Check size={14} /></span>
        <span><strong>Invoice paid</strong><small>Just now · INV-0248</small></span>
        <span className="note-amount">+$2,450</span>
      </div>
      <div className="app-window">
        <div className="window-topbar">
          <div className="window-brand">
            <span className="mini-brand"><i /><i /><i /><i /></span>
            <span>charvix<span>one</span></span>
          </div>
          <div className="window-top-actions">
            <span><Search size={14} /></span><span><Bell size={14} /></span>
            <span className="avatar avatar-small">JD</span>
          </div>
        </div>
        <div className="window-content">
          <aside className="window-sidebar">
            <div className="workspace-switch"><span className="workspace-logo">N</span><span><b>Northstar Studio</b><small>Workspace</small></span><ChevronDown size={13} /></div>
            <div className="sidebar-label">WORKSPACE</div>
            <div className="sidebar-item selected"><span className="sidebar-symbol">◫</span> Overview</div>
            <div className="sidebar-item"><span className="sidebar-symbol purple-symbol">◈</span> Finance</div>
            <div className="sidebar-item"><span className="sidebar-symbol orange-symbol">◉</span> People</div>
            <div className="sidebar-item"><span className="sidebar-symbol blue-symbol">⌁</span> Sales</div>
            <div className="sidebar-item"><span className="sidebar-symbol green-symbol">▧</span> Inventory</div>
            <div className="sidebar-label sidebar-label-lower">YOUR TOOLS</div>
            <div className="sidebar-item"><span className="sidebar-symbol">▤</span> Projects</div>
            <div className="sidebar-item"><span className="sidebar-symbol">⚙</span> Settings</div>
            <div className="sidebar-upgrade"><Sparkles size={13} /><span>Make more happen</span><ArrowUpRight size={12} /></div>
          </aside>
          <main className="dashboard-main">
            <div className="dashboard-greeting">
              <div><span className="eyebrow">MONDAY MORNING · 9:41 AM</span><h3>Good morning, Jamie <span>✦</span></h3><p>Here’s what’s happening across your business.</p></div>
              <button className="dashboard-add"><Plus size={13} /> Create new</button>
            </div>
            <div className="dashboard-metrics">
              <div className="metric-card"><span>Revenue</span><strong>$48,290</strong><small className="metric-up"><ArrowUpRight size={11} /> 12.8% <span>vs last month</span></small><div className="sparkline spark-purple"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div>
              <div className="metric-card"><span>Open opportunities</span><strong>24</strong><small className="metric-up"><ArrowUpRight size={11} /> 8.2% <span>vs last month</span></small><div className="sparkline spark-orange"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div></div>
              <div className="metric-card"><span>Team members</span><strong>18</strong><small className="metric-muted"><span className="online-dot" /> Everyone’s in sync</small><div className="avatar-stack"><span className="avatar avatar-lilac">JD</span><span className="avatar avatar-peach">AL</span><span className="avatar avatar-blue">MK</span><span className="avatar avatar-more">+15</span></div></div>
            </div>
            <div className="dashboard-bottom">
              <div className="activity-card">
                <div className="card-title-row"><strong>Recent activity</strong><button>View all <ArrowUpRight size={11} /></button></div>
                <div className="activity-row"><span className="activity-icon activity-purple">↗</span><span><b>New deal created</b><small>Olivia Chen · 8 min ago</small></span><strong>$4,800</strong></div>
                <div className="activity-row"><span className="activity-icon activity-green">✓</span><span><b>Invoice paid</b><small>Acme Co. · 34 min ago</small></span><strong>$2,450</strong></div>
                <div className="activity-row"><span className="activity-icon activity-orange">＋</span><span><b>New team member</b><small>Max Kim · 1 hour ago</small></span><strong>People</strong></div>
              </div>
              <div className="tasks-card">
                <div className="card-title-row"><strong>Today’s focus</strong><span className="task-count">3</span></div>
                <div className="task-row"><span className="task-check"><Check size={10} /></span><span>Review Q4 budget</span></div>
                <div className="task-row"><span className="task-empty" /><span>Send proposal to Atlas</span></div>
                <div className="task-row"><span className="task-empty" /><span>Team check-in <small>2:30 PM</small></span></div>
                <div className="task-footer">See all tasks <ArrowRight size={11} /></div>
              </div>
            </div>
          </main>
        </div>
      </div>
      <div className="floating-note note-bottom">
        <span className="note-avatar">✨</span>
        <span><strong>Everything in sync</strong><small>5 teams · 30 connected apps</small></span>
        <ArrowDownRight className="note-arrow" size={16} />
      </div>
      <div className="scene-caption"><span><Command size={13} /> All your work, one view</span><CircleHelp size={15} /></div>
    </div>
  );
}

export default function Hero({ onOpenAuth }: { onOpenAuth: () => void }) {
  return (
    <section className="hero" id="home">
      <div className="hero-grid">
        <div className="hero-copy">
          <div className="hero-kicker"><span className="kicker-spark">✳</span> BUSINESS, BETTER CONNECTED</div>
          <h1>One workspace.<br />All your work.<span className="hero-period">✳</span></h1>
          <p className="hero-description">
            The connected business platform that brings your people, processes, and plans together — so you can focus on what’s next.
          </p>
          <div className="hero-actions">
            <button className="button button-dark" type="button" onClick={onOpenAuth}>Build your workspace <ArrowRight size={17} /></button>
            <a className="button button-outline" href="#modules">Explore the platform</a>
          </div>
          <div className="hero-proof">
            <div className="proof-avatars"><span className="proof-avatar proof-one">A</span><span className="proof-avatar proof-two">S</span><span className="proof-avatar proof-three">M</span><span className="proof-avatar proof-four">+</span></div>
            <div><div className="proof-stars">✳ <span>DESIGNED FOR BETTER WORK</span></div><p>One workspace for your whole business</p></div>
          </div>
        </div>
        <DashboardPreview />
      </div>
      <a className="scroll-cue" href="#why-charvix"><span className="scroll-line" /> A better way to work <ArrowDownRight size={14} /></a>
      <span className="hero-side-note">A LITTLE LESS BUSY. A LOT MORE BUSINESS.</span>
    </section>
  );
}
