/* Fictional sample companies and results, written for twelve useful decks.
   Pictures are Fil's own. Nothing here is a claim about a real business. */
const A = (n) => `/art/${n}.webp`;
const S = (layout, content) => [layout, content];
const metric = (value, title, text) => ({ value, title, text });
const card = (title, text) => ({ title, text });
const cover = (label, title, subtitle, image, caption) =>
  S('cover', {
    label,
    title,
    subtitle,
    image,
    caption,
    notes:
      'Illustrative company and figures. Replace these sample results with your own before presenting.',
  });
const end = (label, title, subtitle, caption) =>
  S('closing', { label, title, subtitle, caption });

export const REFERENCE_TEMPLATES = [
  {
    id: 'lakeside-proposal',
    name: 'Lakeside proposal',
    group: 'pitch',
    theme: 'dusk',
    title: 'Alder House · Design proposal',
    about:
      'An architecture proposal in dusk light: a place, its materials, the scope and a cost schedule.',
    slides: [
      cover(
        'Alder House / Proposal 026',
        'Room to live.\nSpace to *breathe.*',
        'A lakeside retreat for two families. Concept design, October 2026.',
        A('lake-house'),
        'Explore the proposal',
      ),
      S('statement', {
        label: 'The brief',
        title: 'Keep the lake in view.\nLet everyday life feel *unhurried.*',
      }),
      S('split', {
        label: 'Living spaces',
        title: 'Warmth after *dark.*',
        body: 'A shared kitchen opens onto the water. Reading lamps, deep window seats and timber walls make winter evenings feel close.',
        image: A('room-evening'),
      }),
      S('cards', {
        label: 'Material schedule',
        title: 'Three quiet *materials.*',
        items: [
          card('Oak', 'Oiled boards in the living rooms; repaired in place.'),
          card('Limestone', 'Honed surfaces at the entrance and kitchen.'),
          card('Wool', 'Soft acoustic panels in the upstairs rooms.'),
        ],
      }),
      S('metrics', {
        label: 'The footprint',
        title: 'Enough room. Less *waste.*',
        items: [
          metric(
            '248 m²',
            'Interior',
            'Four bedrooms and a shared living floor.',
          ),
          metric(
            '38 m²',
            'Covered terrace',
            'Shelter from rain without losing the view.',
          ),
          metric(
            '12%',
            'Less floor area',
            'Against the first concept, with the same rooms.',
          ),
        ],
      }),
      S('table', {
        label: 'Concept allowance / USD',
        title: 'A clear cost *schedule.*',
        columns: ['Work package', 'Allowance', 'Share'],
        rows: [
          ['Structure and envelope', '$420,000', '56%'],
          ['Interior finishes', '$180,000', '24%'],
          ['Landscape', '$75,000', '10%'],
          ['Contingency', '$75,000', '10%'],
        ],
      }),
      S('image', {
        label: 'Morning study',
        title: 'The light comes *home.*',
        image: A('room-morning'),
        caption: 'Interior study / material and light',
      }),
      end(
        'Alder House',
        'Begin with a *conversation.*',
        'Approve the concept allowance by 6 November. Detailed design takes eight weeks.',
        'alder.example',
      ),
    ],
  },
  {
    id: 'studio-week',
    name: 'Studio week',
    group: 'team',
    theme: 'dusk',
    title: 'Stillform · Week 43',
    about:
      'A weekly studio update with work in progress, delivery numbers, a schedule and a clear decision.',
    slides: [
      cover(
        'Stillform / Week 43',
        'Small steps.\nSteady *progress.*',
        'The studio review, 23 October 2026. Three projects, one shared week.',
        A('ridges'),
        'This week in the studio',
      ),
      S('metrics', {
        label: 'Delivery',
        title: 'A week of *finishing.*',
        items: [
          metric('11', 'Drawings signed', 'Against a weekly target of ten.'),
          metric(
            '3',
            'Client reviews',
            'All held with the decision makers present.',
          ),
          metric('1', 'Open decision', 'The courtyard stone finish.'),
        ],
      }),
      S('split', {
        label: 'Alder / Interior',
        title: 'A warmer *welcome.*',
        body: 'The entry joinery is approved. We moved the bench beneath the window and recovered 1.2 metres of circulation.',
        image: A('entrance'),
      }),
      S('cards', {
        label: 'Work in progress',
        title: 'On the *desks.*',
        items: [
          card('Alder House', 'Issue the kitchen set on Tuesday. Owner: Elin.'),
          card(
            'Cove Library',
            'Test the reading-room lighting on Thursday. Owner: Ravi.',
          ),
          card(
            'Moss Rooms',
            'Photograph the sample wall on Friday. Owner: June.',
          ),
        ],
      }),
      S('table', {
        label: 'Next week',
        title: 'Protect the *schedule.*',
        columns: ['Project', 'Next milestone', 'Owner'],
        rows: [
          ['Alder House', 'Kitchen set / 27 Oct', 'Elin'],
          ['Cove Library', 'Lighting test / 29 Oct', 'Ravi'],
          ['Moss Rooms', 'Sample review / 30 Oct', 'June'],
        ],
      }),
      S('quote', {
        quote:
          'The room finally feels like a place to stay, rather than a place to pass through.',
        by: 'Mara / Alder project review',
      }),
      S('statement', {
        label: 'Decision needed',
        title:
          'Choose the courtyard stone by Tuesday so the order stays on *time.*',
      }),
      end(
        'Stillform / Next review 30 Oct',
        'Leave room for the *work.*',
        'Elin will circulate the three finish samples today.',
        'studio.stillform.example',
      ),
    ],
  },
  {
    id: 'ring-seed',
    name: 'Ring seed pitch',
    group: 'pitch',
    theme: 'gilded',
    title: 'Orin · Seed investment',
    about:
      'A hardware seed pitch: the problem, product, pilot results, revenue model and a precise ask.',
    slides: [
      cover(
        'Orin / Seed 2026',
        'REST\nWITH\nINTENT',
        'A quiet ring that helps shift workers find a repeatable sleep routine.',
        A('ring'),
        'Meet Orin',
      ),
      S('statement', {
        label: 'The problem',
        title:
          'A changing shift should not mean starting from zero every night.',
      }),
      S('split', {
        label: 'The product',
        title: 'ONE SMALL\nCHANGE',
        body: 'Wear the ring through a work cycle. Each morning, the app suggests a practical bedtime window based on your own routine.',
        image: A('ring-rest'),
      }),
      S('metrics', {
        label: 'Eight-week pilot / 120 members',
        title: 'EARLY SIGNALS',
        items: [
          metric(
            '84%',
            'Week-eight retention',
            '101 of 120 members stayed active.',
          ),
          metric(
            '5.2',
            'Nights each week',
            'Median wear frequency during the pilot.',
          ),
          metric(
            '72',
            'Paid reservations',
            'Refundable deposits from pilot members.',
          ),
        ],
      }),
      S('chart', {
        label: 'Pilot engagement',
        title: 'A ROUTINE THAT STICKS',
        chart: {
          type: 'line',
          labels: ['Week 2', 'Week 4', 'Week 6', 'Week 8'],
          series: [{ name: 'Active members', values: [114, 108, 104, 101] }],
          values: true,
        },
      }),
      S('cards', {
        label: 'Business model',
        title: 'HARDWARE + MEMBERSHIP',
        items: [
          card('$229 ring', 'One-time purchase. Target landed cost: $82.'),
          card('$5 monthly', 'Optional routine history and weekly reports.'),
          card(
            'Team pilots',
            'Employer-sponsored trials, with individual privacy.',
          ),
        ],
      }),
      S('table', {
        label: 'Use of funds / 18 months',
        title: 'BUILD THE FIRST RUN',
        columns: ['Allocation', 'Amount', 'Outcome'],
        rows: [
          ['Manufacturing', '$900k', 'First 6,000 rings'],
          ['Product team', '$750k', 'Hardware and app'],
          ['Pilot partnerships', '$300k', 'Six employer pilots'],
          ['Reserve', '$450k', 'Certification and buffer'],
        ],
      }),
      end(
        'Orin / Seed round',
        'RAISING\n$2.4M',
        'Finish certification, manufacture the first run and test demand beyond the pilot.',
        'invest@orin.example',
      ),
    ],
  },
  {
    id: 'quarterly-signals',
    name: 'Quarterly signals',
    group: 'business',
    theme: 'gilded',
    title: 'Northline · Q3 review',
    about:
      'A leadership review with revenue, retention, targets, lessons and the next quarter’s investments.',
    slides: [
      cover(
        'Northline / Q3 2026',
        'MORE\nSIGNAL.\nLESS NOISE.',
        'Infrastructure that helps small teams understand their production systems.',
        A('data-hall'),
        'The quarter in review',
      ),
      S('metrics', {
        label: 'Q3 results',
        title: 'STEADY, PROFITABLE GROWTH',
        items: [
          metric('$1.8M', 'Quarter revenue', 'Up from $1.5M in Q2.'),
          metric(
            '112%',
            'Net retention',
            'A four-point increase this quarter.',
          ),
          metric('96', 'New accounts', 'Against a target of ninety.'),
        ],
      }),
      S('chart', {
        label: 'Revenue / USD millions',
        title: 'THREE MONTHS ABOVE PLAN',
        chart: {
          type: 'bar',
          labels: ['July', 'August', 'September'],
          series: [
            { name: 'Plan', values: [0.54, 0.56, 0.58] },
            { name: 'Actual', values: [0.57, 0.6, 0.63] },
          ],
          prefix: '$',
          suffix: 'M',
        },
      }),
      S('table', {
        label: 'Operating scorecard',
        title: 'WHAT MOVED',
        columns: ['Measure', 'Target', 'Actual'],
        rows: [
          ['Gross margin', '78%', '80%'],
          ['New accounts', '90', '96'],
          ['Support first reply', '30 min', '24 min'],
          ['Net retention', '110%', '112%'],
        ],
      }),
      S('cards', {
        label: 'Lessons',
        title: 'KEEP / CHANGE / TEST',
        items: [
          card('Keep', 'The guided migration reduced setup tickets by 18%.'),
          card('Change', 'Limit enterprise pilots to two concurrent teams.'),
          card('Test', 'Give teams a weekly summary before adding alerts.'),
        ],
      }),
      S('split', {
        label: 'Customer work',
        title: 'SEE THE\nWHOLE SYSTEM',
        body: 'The service map is now used weekly by 61% of paid accounts. Next: show ownership beside each dependency.',
        image: A('city-dusk'),
      }),
      S('statement', {
        label: 'Q4 priority',
        title: 'Make the first useful answer arrive in under five minutes.',
      }),
      end(
        'Northline / Q4 planning',
        'FOCUS\nTHE NEXT\nQUARTER',
        'Approve two engineers for onboarding. Review activation weekly from 2 November.',
        'Questions',
      ),
    ],
  },
  {
    id: 'pocket-launch',
    name: 'Pocket launch',
    group: 'product',
    theme: 'toybox',
    title: 'Pebble · Product launch',
    about:
      'A playful product reveal with native toy shapes, a feature set, pilot data and a launch checklist.',
    slides: [
      cover(
        'Pebble / Product reveal',
        'A LITTLE\nMORE\nPLAY.',
        'A pocket phone for the things you meant to do today.',
        A('pebble'),
        'Meet Pebble',
      ),
      S('statement', {
        label: 'The idea',
        title: 'Useful in your hand. Easy to put away.',
      }),
      S('split', {
        label: 'Designed for daily life',
        title: 'KEEP THE\nGOOD BITS.',
        body: 'Calls, maps, music and a camera. A quiet home screen keeps the rest a deliberate choice.',
        image: A('pebble-close'),
      }),
      S('cards', {
        label: 'What is new',
        title: 'THREE SMALL DELIGHTS',
        items: [
          card(
            'A tactile dial',
            'Turn to change the volume. Press to quiet the day.',
          ),
          card('A daily shelf', 'Keep three useful things on the home screen.'),
          card(
            'A softer finish',
            'A matte shell in cloud, clay and pale blue.',
          ),
        ],
      }),
      S('metrics', {
        label: 'Prototype specifications',
        title: 'MADE TO GO WITH YOU',
        items: [
          metric('168 g', 'Weight', 'Including the 3,600 mAh battery.'),
          metric('5.8″', 'Display', 'A compact matte OLED screen.'),
          metric('36 h', 'Battery target', 'Under our mixed-use test profile.'),
        ],
      }),
      S('chart', {
        label: 'Four-week pilot / 48 people',
        title: 'LESS UNPLANNED SCREEN TIME',
        chart: {
          type: 'bar',
          labels: ['Week 1', 'Week 2', 'Week 3', 'Week 4'],
          series: [{ name: 'Daily minutes', values: [142, 128, 119, 111] }],
          suffix: ' min',
        },
      }),
      S('table', {
        label: 'Launch checklist',
        title: 'READY, SET, GO',
        columns: ['Milestone', 'Date', 'Owner'],
        rows: [
          ['Press preview', '4 Nov', 'Iris'],
          ['Reservations open', '11 Nov', 'Noah'],
          ['First 500 ship', '2 Dec', 'Sam'],
        ],
      }),
      end(
        'Pebble / First edition',
        'MAKE\nROOM FOR\nYOUR DAY.',
        'Reservations open 11 November. First edition: 500 devices at $349.',
        'pebble.example',
      ),
    ],
  },
  {
    id: 'team-assembly',
    name: 'Team assembly',
    group: 'team',
    theme: 'toybox',
    title: 'Oddbit · October all-hands',
    about:
      'An all-hands with wins, customer numbers, team priorities and a clear request for help.',
    slides: [
      cover(
        'Oddbit / October assembly',
        'GOOD\nTHINGS\nTOGETHER.',
        'A monthly look at the work, the people and what we will make next.',
        A('shapes'),
        'October at Oddbit',
      ),
      S('metrics', {
        label: 'The month',
        title: 'SMALL TEAM. REAL PROGRESS.',
        items: [
          metric('1,240', 'Weekly teams', 'Up from 1,080 in September.'),
          metric(
            '18',
            'Improvements',
            'Twelve came directly from support calls.',
          ),
          metric('4.7/5', 'Help rating', 'Across 186 resolved conversations.'),
        ],
      }),
      S('cards', {
        label: 'Three wins',
        title: 'LOOK WHAT WE MADE',
        items: [
          card('Faster invites', 'A teammate can join a project in two steps.'),
          card(
            'Better search',
            'Find a file by its contents, not just its title.',
          ),
          card(
            'A calmer inbox',
            'Replies stay together in one readable thread.',
          ),
        ],
      }),
      S('chart', {
        label: 'Weekly active teams',
        title: 'MORE PEOPLE RETURN',
        chart: {
          type: 'line',
          labels: ['July', 'August', 'September', 'October'],
          series: [{ name: 'Teams', values: [820, 940, 1080, 1240] }],
        },
      }),
      S('split', {
        label: 'Behind the scenes',
        title: 'TRY IT.\nBREAK IT.\nTELL US.',
        body: 'The new mobile prototype is ready for staff testing. Bring one real project and report the first thing that slows you down.',
        image: A('pebble-play'),
      }),
      S('table', {
        label: 'November priorities',
        title: 'ONE OWNER EACH',
        columns: ['Priority', 'Owner', 'Success measure'],
        rows: [
          ['Mobile pilot', 'Asha', '30 active testers'],
          ['Search quality', 'Ben', '85% useful first results'],
          ['Support guide', 'Luca', 'Top 20 questions covered'],
        ],
      }),
      S('quote', {
        quote:
          'The best change this month was the one that saved our team five minutes every morning.',
        by: 'Mina / Customer team',
      }),
      end(
        'Oddbit / Next assembly 20 Nov',
        'YOUR\nTURN.',
        'Questions, awkward demos and ideas that need a second pair of hands.',
        'Ask a question',
      ),
    ],
  },
  {
    id: 'research-notebook',
    name: 'Research notebook',
    group: 'business',
    theme: 'sketch',
    title: 'Pathwell · Research findings',
    about:
      'A research readout that distinguishes observations, evidence and a testable recommendation.',
    slides: [
      cover(
        'Pathwell / Study 005',
        'DRAW THE\nWORK BEFORE\nTHE TOOL.',
        'How independent teams plan a busy week. Research readout, October 2026.',
        A('notebook'),
        'Read the findings',
      ),
      S('metrics', {
        label: 'Method',
        title: 'A SMALL, DEEP STUDY',
        items: [
          metric(
            '24',
            'Interviews',
            '45 minutes each, across six small teams.',
          ),
          metric(
            '168',
            'Diary entries',
            'One week of real planning decisions.',
          ),
          metric('6', 'Prototype tests', 'One participant from each team.'),
        ],
      }),
      S('cards', {
        label: 'Observed patterns',
        title: 'THREE THINGS WE SAW',
        items: [
          card(
            'Plans begin on paper',
            'People sketch the week before opening an app.',
          ),
          card(
            'Ownership stays implicit',
            'The task is recorded; who decides is not.',
          ),
          card(
            'Changes scatter',
            'Updates arrive in chat, email and meetings.',
          ),
        ],
      }),
      S('chart', {
        label: 'Diary coding / 168 entries',
        title: 'WHERE PLANS CHANGE',
        chart: {
          type: 'donut',
          labels: ['New request', 'Dependency', 'Estimate', 'Other'],
          series: [{ name: 'Entries', values: [72, 48, 30, 18] }],
        },
      }),
      S('quote', {
        quote:
          'I know what everyone is doing. I do not know what is waiting for me.',
        by: 'Participant 08 / Studio manager',
      }),
      S('split', {
        label: 'Prototype',
        title: 'MAKE THE\nHANDOFF VISIBLE',
        body: 'Show the next decision beside the task. Test whether a named decision owner reduces the need for status messages.',
        image: A('pencil-sketch'),
      }),
      S('table', {
        label: 'Next experiment',
        title: 'WHAT WE WILL MEASURE',
        columns: ['Measure', 'Baseline', 'Two-week target'],
        rows: [
          ['Status questions / team / week', '18', '12 or fewer'],
          ['Unowned decisions', '7', '2 or fewer'],
          ['Plan updated by Friday', '3 of 6 teams', '5 of 6 teams'],
        ],
      }),
      end(
        'Pathwell / Research',
        'TEST THE\nSMALLEST\nUSEFUL CHANGE.',
        'Run the handoff experiment with the same six teams. Readout on 13 November.',
        'research.pathwell.example',
      ),
    ],
  },
  {
    id: 'design-workshop',
    name: 'Design workshop',
    group: 'education',
    theme: 'sketch',
    title: 'Fieldwork · Service design workshop',
    about:
      'A 90-minute workshop with a learning goal, a worked example, a timed exercise and review criteria.',
    slides: [
      cover(
        'Fieldwork / Workshop 005',
        'MAKE THE\nINVISIBLE\nVISIBLE.',
        'A 90-minute service design workshop. Map one handoff and leave with one experiment.',
        A('workshop'),
        'Begin the workshop',
      ),
      S('statement', {
        label: 'Learning goal',
        title:
          'By the end, you can turn a vague handoff into a visible sequence of decisions.',
      }),
      S('table', {
        label: 'Session plan',
        title: 'NINETY MINUTES',
        columns: ['Time', 'Activity', 'Output'],
        rows: [
          ['00–15', 'Observe a real case', 'One shared story'],
          ['15–40', 'Map the handoff', 'A current-state map'],
          ['40–65', 'Redesign one step', 'Two alternatives'],
          ['65–90', 'Test and review', 'One experiment'],
        ],
      }),
      S('split', {
        label: 'Worked example',
        title: 'FROM REQUEST\nTO READY',
        body: 'A library visitor reserves a book. Trace the request from the website to the shelf, including what the visitor cannot see.',
        image: A('notebook'),
      }),
      S('cards', {
        label: 'Exercise / groups of three',
        title: 'MAP BEFORE YOU SOLVE',
        items: [
          card(
            'Observe',
            'Choose a handoff someone in the group experienced this week.',
          ),
          card(
            'Name',
            'Write the action, owner and waiting time for each step.',
          ),
          card(
            'Question',
            'Circle the step where nobody knows what happens next.',
          ),
        ],
      }),
      S('metrics', {
        label: 'Working limits',
        title: 'KEEP THE MAP SMALL',
        items: [
          metric('1', 'Real case', 'Use one person and one outcome.'),
          metric(
            '6',
            'Steps maximum',
            'Combine steps that have the same owner.',
          ),
          metric('15 min', 'First sketch', 'Leave enough time to discuss it.'),
        ],
      }),
      S('quote', {
        quote: 'A useful map makes the next question easier to ask.',
        by: 'Fieldwork / Facilitation notes',
      }),
      end(
        'Fieldwork / Take it back to work',
        'TRY ONE\nCHANGE\nTHIS WEEK.',
        'Name an owner, choose a measure and schedule a 15-minute review.',
        'Share your experiment',
      ),
    ],
  },
  {
    id: 'tea-house-story',
    name: 'Tea house story',
    group: 'creative',
    theme: 'vellum',
    title: 'Morrow Tea · Case study',
    about:
      'A brand case study in cream, plum and orange: the brief, packaging, launch evidence and results.',
    slides: [
      cover(
        'Morrow Tea / A brand study',
        'An ordinary hour,\nmade memorable.',
        'A small tea house finds a place in the everyday. Brand and packaging, 2026.',
        A('ridges'),
        'Open the case study',
      ),
      S('statement', {
        label: 'The brief',
        title:
          'Make a daily ritual feel considered without making it feel precious.',
      }),
      S('split', {
        label: 'The range',
        title: 'A family, not a collection.',
        body: 'One tin, three blends and a colour for each time of day. The labels share a quiet hierarchy that works on a busy shelf.',
        image: A('tea-tins'),
      }),
      S('cards', {
        label: 'Design decisions',
        title: 'Three things held constant.',
        items: [
          card(
            'A useful tin',
            'A wide lid, a flat label and room for a refill.',
          ),
          card(
            'Plain language',
            'Describe the flavour before the origin story.',
          ),
          card('Warm pictures', 'Show the tea where people actually drink it.'),
        ],
      }),
      S('image', {
        label: 'At home',
        title: 'Leave it on the shelf.',
        image: A('tea-shelf'),
        caption: 'Plate 03 / the everyday setting',
      }),
      S('chart', {
        label: 'First eight weeks / units',
        title: 'Refills found their rhythm.',
        chart: {
          type: 'bar',
          labels: ['Weeks 1–2', 'Weeks 3–4', 'Weeks 5–6', 'Weeks 7–8'],
          series: [
            { name: 'Tins', values: [320, 280, 240, 230] },
            { name: 'Refills', values: [40, 110, 175, 225] },
          ],
        },
      }),
      S('metrics', {
        label: 'Launch results',
        title: 'A modest launch, measured.',
        items: [
          metric(
            '1,620',
            'Units sold',
            '1,070 tins and 550 refills in eight weeks.',
          ),
          metric('8', 'Stockists', 'Independent shops in three cities.'),
          metric(
            '31%',
            'Repeat buyers',
            'Among the first month’s direct customers.',
          ),
        ],
      }),
      end(
        'Morrow Tea / Studio Linden',
        'Make time\nfor a good cup.',
        'Brand, packaging and a launch shop. A sample case study by Studio Linden.',
        'linden.example',
      ),
    ],
  },
  {
    id: 'craft-portfolio',
    name: 'Craft portfolio',
    group: 'creative',
    theme: 'vellum',
    title: 'Studio Linden · Selected work',
    about:
      'A portfolio of objects and spaces, framed like collected plates with scope, outcomes and availability.',
    slides: [
      cover(
        'Studio Linden / Selected work',
        'Objects with\na little life.',
        'Brand, packaging and digital places for people who care how things are made.',
        A('city-dusk'),
        'Selected work',
      ),
      S('statement', {
        label: 'Our approach',
        title:
          'Start with what people touch. Let the rest of the identity follow.',
      }),
      S('split', {
        label: '01 / Morrow Tea',
        title: 'A daily ritual, in three tins.',
        body: 'Naming, packaging and a launch shop for a small tea house. Eight weeks from first workshop to shelf.',
        image: A('tea-tins'),
      }),
      S('image', {
        label: '02 / Common Clay',
        title: 'A study in useful forms.',
        image: A('still-life'),
        caption: 'Plate 02 / pottery identity and art direction',
      }),
      S('cards', {
        label: 'What we make',
        title: 'From first thought to final detail.',
        items: [
          card(
            'Identity',
            'Names, wordmarks, type and a small set of working rules.',
          ),
          card('Objects', 'Packaging and printed pieces tested at real size.'),
          card(
            'Digital',
            'A clear shop or site that carries the same character.',
          ),
        ],
      }),
      S('table', {
        label: 'Selected commissions',
        title: 'The work, at a glance.',
        columns: ['Project', 'Scope', 'Delivery'],
        rows: [
          ['Morrow Tea', 'Identity + packaging', '8 weeks'],
          ['Common Clay', 'Art direction + shop', '6 weeks'],
          ['Dayroom', 'Identity + booking site', '10 weeks'],
        ],
      }),
      S('quote', {
        quote:
          'Every decision felt connected to the people who would use the thing.',
        by: 'Lea / Common Clay founder',
      }),
      end(
        'Studio Linden / New commissions',
        'What are you\nworking on?',
        'Two project openings for January 2027. Start with a short note about the work.',
        'hello@linden.example',
      ),
    ],
  },
  {
    id: 'device-roadmap',
    name: 'Device roadmap',
    group: 'product',
    theme: 'blackout',
    title: 'Form 01 · Product roadmap',
    about:
      'A hardware roadmap with a product principle, engineering limits, milestones and a release gate.',
    slides: [
      cover(
        'Form / Product planning',
        'form 01',
        'a phone, a camera, a quiet tool. the next six months.',
        A('form-phone'),
        'roadmap',
      ),
      S('statement', {
        label: 'Product principle',
        title: 'Every new feature must make one everyday action easier.',
      }),
      S('split', {
        label: 'The next release',
        title: 'less friction.',
        body: 'A camera that opens in one gesture. A battery that lasts through a full travel day. Fewer reasons to look for a charger.',
        image: A('form-detail'),
      }),
      S('cards', {
        label: 'Three workstreams',
        title: 'focus the work.',
        items: [
          card('Camera', 'Reduce cold-start time below 700 milliseconds.'),
          card('Power', 'Cut overnight standby drain below 3%.'),
          card('Repair', 'Replace the battery in under ten minutes.'),
        ],
      }),
      S('chart', {
        label: 'Camera cold start / milliseconds',
        title: 'the first frame, sooner.',
        chart: {
          type: 'line',
          labels: ['Build 12', 'Build 16', 'Build 20', 'Target'],
          series: [{ name: 'Cold start', values: [1120, 940, 780, 700] }],
          suffix: ' ms',
        },
      }),
      S('table', {
        label: 'Release sequence',
        title: 'six months. three gates.',
        columns: ['Gate', 'Date', 'Evidence'],
        rows: [
          ['Engineering validation', 'November', '40 units / full test pass'],
          ['Pilot production', 'January', '300 units / yield above 95%'],
          ['Public release', 'March', 'Repair stock and support ready'],
        ],
      }),
      S('metrics', {
        label: 'Release criteria',
        title: 'ready means measured.',
        items: [
          metric(
            '<700 ms',
            'Camera start',
            '95th percentile over 1,000 opens.',
          ),
          metric('<3%', 'Standby drain', 'Eight hours, cellular connected.'),
          metric('95%', 'Assembly yield', 'Across the pilot production run.'),
        ],
      }),
      end(
        'Form / Engineering + Design',
        'ship when\nit is ready.',
        'Review the engineering gate on 27 November. Publish the test results with the decision.',
        'form.example',
      ),
    ],
  },
  {
    id: 'new-joiner-guide',
    name: 'New joiner guide',
    group: 'team',
    theme: 'blackout',
    title: 'Form · Your first month',
    about:
      'A practical onboarding deck: principles, people, first-week tasks, working tools and a first-month plan.',
    slides: [
      cover(
        'Form / Welcome',
        'start here.',
        'a small team making useful objects. your first month at form.',
        A('form-desk'),
        'welcome',
      ),
      S('statement', {
        label: 'How we work',
        title:
          'Make a clear promise. Show the work. Ask early when the promise needs to change.',
      }),
      S('cards', {
        label: 'Your first three conversations',
        title: 'meet the people.',
        items: [
          card(
            'Alex / Your buddy',
            'Find the tools, the workshop and a good lunch.',
          ),
          card(
            'Jules / Design',
            'See the current prototypes and the open questions.',
          ),
          card(
            'Ren / Engineering',
            'Learn how a change moves from sketch to test.',
          ),
        ],
      }),
      S('split', {
        label: 'The workshop',
        title: 'touch the product.',
        body: 'Spend your second afternoon assembling a prototype with Ren. Keep notes on every step that feels confusing.',
        image: A('halden-desk'),
      }),
      S('table', {
        label: 'Week one',
        title: 'a useful first week.',
        columns: ['Day', 'Activity', 'With'],
        rows: [
          ['Monday', 'Access, tools and team lunch', 'Alex'],
          ['Tuesday', 'Prototype assembly', 'Ren'],
          ['Wednesday', 'Customer call and notes', 'Jules'],
          ['Thursday', 'Pick a small improvement', 'Your lead'],
          ['Friday', 'Show what you learned', 'The team'],
        ],
      }),
      S('metrics', {
        label: 'First month',
        title: 'learn. make. share.',
        items: [
          metric(
            '5',
            'Customer conversations',
            'Listen before proposing a solution.',
          ),
          metric('1', 'Small improvement', 'Choose something you can finish.'),
          metric(
            '2',
            'Feedback sessions',
            'One halfway through; one at month end.',
          ),
        ],
      }),
      S('quote', {
        quote:
          'A question asked on Monday can save a week of polishing the wrong thing.',
        by: 'Form / Working notes',
      }),
      end(
        'Form / You are part of the team',
        'bring your\nquestions.',
        'Your buddy is Alex. The team handbook and current decisions are in the shared workspace.',
        'Let us begin',
      ),
    ],
  },
];
