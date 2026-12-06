import {
  BadgeDollarSign,
  Boxes,
  ChartNoAxesCombined,
  Megaphone,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

export type ModuleGroup = {
  name: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  modules: string[];
};

export type ModuleDetail = {
  summary: string;
  detail: string;
  outcome: string;
};

export const moduleDetails: Record<string, ModuleDetail> = {
  Accounting: {
    summary: 'A clear view of your books, without the end-of-month scramble.',
    detail: 'Keep transactions, tax entries, and reconciliations together. Review what has been matched, spot items that need attention, and prepare a reliable picture for your accountant.',
    outcome: 'Spend less time chasing figures and more time acting on them.',
  },
  Invoicing: {
    summary: 'Get polished invoices out and keep an eye on what is due.',
    detail: 'Create a quote or invoice from a customer order, set payment terms, and see which balances are open or overdue. A tidy trail makes follow-ups feel straightforward.',
    outcome: 'Know who needs a nudge and what cash is on its way.',
  },
  Expenses: {
    summary: 'Turn scattered receipts into an orderly expense record.',
    detail: 'Collect staff claims with their receipts, review spending by category, and route submissions for approval before they reach your books.',
    outcome: 'Reimburse people promptly while keeping spending accountable.',
  },
  Sign: {
    summary: 'Move agreements from draft to signed without the printing loop.',
    detail: 'Prepare a document for the right signers, send it for review, and keep the completed copy alongside its signature history.',
    outcome: 'Make approvals easier to follow from either side of the table.',
  },
  Spreadsheet: {
    summary: 'Explore business data in a familiar grid that stays connected.',
    detail: 'Arrange operational figures into useful tables, compare periods, and share a focused view with colleagues without maintaining another disconnected copy.',
    outcome: 'Answer everyday questions with context that is easier to trust.',
  },
  ESG: {
    summary: 'Bring sustainability measures into the same view as operations.',
    detail: 'Organize environmental and social indicators, track progress against your own targets, and gather the figures you need for internal updates.',
    outcome: 'Make progress visible and identify where the next improvement matters.',
  },
  Employees: {
    summary: 'Give every employee a dependable home for work essentials.',
    detail: 'Keep role details, team information, and important documents together. Employees and managers can find the basics without digging through old messages.',
    outcome: 'A more consistent experience from someone’s first day onward.',
  },
  Payroll: {
    summary: 'Keep pay information organized around your people and process.',
    detail: 'Bring employee records and pay inputs into a structured workflow, review changes before a run, and keep a clear record of what was processed.',
    outcome: 'Reduce last-minute surprises and make pay periods easier to manage.',
  },
  Recruitment: {
    summary: 'Give promising candidates a thoughtful path through hiring.',
    detail: 'Track applicants by role, capture interview notes, and see which conversations need a next step. Your team can coordinate without losing the human touch.',
    outcome: 'Spend less time piecing together a candidate’s story.',
  },
  'Time Off': {
    summary: 'Make leave requests and team availability easier to see.',
    detail: 'Employees can request time away, managers can review it against team plans, and everyone can check approved absences in one shared calendar.',
    outcome: 'Plan coverage with fewer calendar surprises.',
  },
  Appraisals: {
    summary: 'Turn performance conversations into steady, useful progress.',
    detail: 'Set review cycles, gather reflections from employees and managers, and capture goals worth revisiting. Keep the conversation focused on growth, not just forms.',
    outcome: 'Connect feedback to concrete next steps.',
  },
  Fleet: {
    summary: 'Know which vehicles are available, assigned, and due for attention.',
    detail: 'Keep vehicle records and assignments together, note service needs, and review the costs and usage associated with your fleet.',
    outcome: 'Keep people moving while avoiding preventable downtime.',
  },
  CRM: {
    summary: 'Give every opportunity a next step your team can see.',
    detail: 'Organize leads and customer conversations into a shared pipeline. Record calls, notes, and follow-ups so a promising deal does not depend on one person’s memory.',
    outcome: 'Build a more dependable rhythm from first hello to decision.',
  },
  Sales: {
    summary: 'Shape customer proposals into orders your team can deliver.',
    detail: 'Prepare quotations, manage pricing, and follow an accepted order through its handoff. Keep the customer conversation close to the details of the deal.',
    outcome: 'Make the move from agreement to fulfillment feel seamless.',
  },
  Subscriptions: {
    summary: 'Keep recurring services and renewals from slipping through the cracks.',
    detail: 'Set up repeat plans, track their billing rhythm, and review upcoming renewals or changes. Your team can see the relationship beyond a single transaction.',
    outcome: 'Give recurring revenue a clear, manageable home.',
  },
  'POS Shop': {
    summary: 'Keep a shop checkout quick while stock stays in the picture.',
    detail: 'Ring up in-store purchases through a simple sales flow and keep the resulting orders connected to your product and inventory records.',
    outcome: 'Serve the person at the counter without losing the back-office trail.',
  },
  'POS Restaurant': {
    summary: 'Help a busy service run smoothly from order to payment.',
    detail: 'Capture table orders, pass the right details to the kitchen, and settle the bill when guests are ready. Keep service moving through the rush.',
    outcome: 'Spend more attention on hospitality and less on handoffs.',
  },
  Rental: {
    summary: 'Coordinate bookings, availability, and returns for rentable items.',
    detail: 'See when equipment or assets are reserved, plan handovers, and track returns so the next booking starts with a clear picture of availability.',
    outcome: 'Make better use of what you own and promise only what is free.',
  },
  'Social Marketing': {
    summary: 'Plan a consistent social presence without losing the thread.',
    detail: 'Draft posts, organize a publishing calendar, and review what is planned across your social channels in one place.',
    outcome: 'Keep your brand active with a cadence your team can sustain.',
  },
  'Email Marketing': {
    summary: 'Send useful email campaigns to the people who want to hear from you.',
    detail: 'Build a clear campaign, choose the right audience, and review engagement so the next message can be more relevant than the last.',
    outcome: 'Turn a mailing list into a more thoughtful customer conversation.',
  },
  'SMS Marketing': {
    summary: 'Deliver concise updates when a timely message matters.',
    detail: 'Prepare short campaigns for an opted-in audience, schedule them around the moment, and keep an eye on delivery and response.',
    outcome: 'Make important messages easy to notice and easy to act on.',
  },
  'Marketing Automation': {
    summary: 'Let timely follow-ups happen when a customer takes the next step.',
    detail: 'Connect audience actions to a simple sequence of messages and pauses. Review the journey so each touchpoint has a clear purpose.',
    outcome: 'Stay responsive at scale without making every interaction feel automatic.',
  },
  WhatsApp: {
    summary: 'Bring customer conversations into a channel they already use.',
    detail: 'Coordinate business messages and replies with the customer context your team needs, so conversations are easier to continue and hand over.',
    outcome: 'Keep useful exchanges from getting stranded on one device.',
  },
  Surveys: {
    summary: 'Ask focused questions and turn responses into better decisions.',
    detail: 'Create a survey for customers or colleagues, collect feedback in one place, and review patterns that can guide a practical follow-up.',
    outcome: 'Make listening part of how your team improves.',
  },
  Inventory: {
    summary: 'See what is on hand and where it needs to go next.',
    detail: 'Follow stock across locations and movements, check availability before promising an order, and spot items that need replenishing.',
    outcome: 'Give sales and operations a shared, current view of goods.',
  },
  Manufacturing: {
    summary: 'Coordinate the materials and work involved in making a product.',
    detail: 'Plan production around a bill of materials, organize work steps, and follow an order through completion so teams know what is ready and what is not.',
    outcome: 'Make production status easier to understand across the floor.',
  },
  Maintenance: {
    summary: 'Look after equipment before small issues become lost production time.',
    detail: 'Schedule preventive work, log breakdowns, and keep a record of what was serviced and when. Teams can see upcoming tasks as well as urgent repairs.',
    outcome: 'Protect uptime with maintenance that is planned, not forgotten.',
  },
  PLM: {
    summary: 'Keep product changes organized from proposal through release.',
    detail: 'Coordinate engineering changes, review the impact on product documents, and give the people involved a clear path to approve the next version.',
    outcome: 'Help everyone build from the same current design.',
  },
  Quality: {
    summary: 'Catch issues at the checkpoints that matter to your process.',
    detail: 'Define quality checks, record inspection results, and follow issues through corrective actions. Keep evidence close to the product or operation it concerns.',
    outcome: 'Turn repeat problems into specific improvements.',
  },
  Purchase: {
    summary: 'Make buying decisions with a clearer view of needs and suppliers.',
    detail: 'Collect purchase requests, compare supplier offers, and follow approved orders through receipt so commitments do not disappear into inboxes.',
    outcome: 'Buy with more confidence and fewer avoidable delays.',
  },
};

export const moduleGroups: ModuleGroup[] = [
  {
    name: 'Finance',
    description: 'Know where every number stands.',
    icon: BadgeDollarSign,
    accent: 'violet',
    modules: ['Accounting', 'Invoicing', 'Expenses', 'Sign', 'Spreadsheet', 'ESG'],
  },
  {
    name: 'Human Resources',
    description: 'Make work better for everyone.',
    icon: UsersRound,
    accent: 'coral',
    modules: ['Employees', 'Payroll', 'Recruitment', 'Time Off', 'Appraisals', 'Fleet'],
  },
  {
    name: 'Sales',
    description: 'Turn every conversation into momentum.',
    icon: ChartNoAxesCombined,
    accent: 'blue',
    modules: ['CRM', 'Sales', 'Subscriptions', 'POS Shop', 'POS Restaurant', 'Rental'],
  },
  {
    name: 'Marketing',
    description: 'Create moments people remember.',
    icon: Megaphone,
    accent: 'amber',
    modules: [
      'Social Marketing',
      'Email Marketing',
      'SMS Marketing',
      'Marketing Automation',
      'WhatsApp',
      'Surveys',
    ],
  },
  {
    name: 'Supply Chain',
    description: 'Keep everything moving, end to end.',
    icon: Boxes,
    accent: 'green',
    modules: ['Inventory', 'Manufacturing', 'Maintenance', 'PLM', 'Quality', 'Purchase'],
  },
];
