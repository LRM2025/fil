/* Canvas templates: each adds a prompt wired into a generation node with the
   right medium and aspect ratio (a Code node's format too). Words in
   [brackets] are meant to be replaced. */

export const TEMPLATES = [
  {
    id: 'youtube',
    name: 'YouTube cover',
    icon: 'image',
    blurb:
      'Three thumbnail layouts that stay readable at small sizes: a reaction portrait, giant titles and a channel banner.',
    items: [
      {
        id: 'yt-portrait',
        name: 'Portrait',
        medium: 'image',
        ar: '16:9',
        prompt:
          'YouTube thumbnail. Close-up portrait of [creator] on the right third, expressive reaction, crisp rim light, bold complementary background, clear space on the left for a short title. High contrast, saturated, sharp, readable at small sizes.',
      },
      {
        id: 'yt-titles',
        name: 'Giant titles',
        medium: 'image',
        ar: '16:9',
        prompt:
          'YouTube thumbnail with giant bold title text reading "[TITLE]" filling most of the frame. Heavy sans-serif, thick outline and drop shadow, one supporting image of [subject] behind the type, punchy high-contrast colours, legible at small sizes.',
      },
      {
        id: 'yt-banner',
        name: 'Banner',
        medium: 'image',
        ar: '16:9',
        prompt:
          'YouTube channel banner. Wide composition with the key content centred in the middle safe area: [channel name] wordmark and a short tagline over a [theme] background in [brand colours]. Clean, balanced layout with calm edges that can be cropped.',
      },
    ],
  },
  {
    id: 'ugc',
    name: 'UGC video',
    icon: 'film',
    blurb:
      'Vertical phone-shot clips for ads: a product review, an unboxing and a testimonial.',
    items: [
      {
        id: 'ugc-review',
        name: 'Product review',
        medium: 'video',
        ar: '9:16',
        prompt:
          'Vertical UGC video shot on a phone. A person in their kitchen holds up [product] and talks to the camera with genuine excitement, natural window light, casual handheld framing with slight shake.',
      },
      {
        id: 'ugc-unboxing',
        name: 'Unboxing',
        medium: 'video',
        ar: '9:16',
        prompt:
          'Vertical UGC unboxing. Top-down handheld shot of hands opening a [product] box on a wooden desk, natural daylight, tactile packaging details, satisfying reveal of the product.',
      },
      {
        id: 'ugc-testimonial',
        name: 'Testimonial',
        medium: 'video',
        ar: '9:16',
        prompt:
          'Vertical UGC testimonial. A person sitting in their parked car speaks to the phone camera about how [product] helped them [result], authentic delivery, soft daylight, steady eye contact.',
      },
    ],
  },
  {
    id: 'portraits',
    name: 'Studio portraits',
    icon: 'user',
    blurb:
      'A professional headshot, an editorial portrait and a consistent team-page portrait.',
    items: [
      {
        id: 'headshot',
        name: 'Headshot',
        medium: 'image',
        ar: '3:4',
        prompt:
          'Professional studio headshot of [person], shoulders up, soft key light with gentle fill, neutral grey seamless backdrop, sharp focus on the eyes, natural skin texture, 85mm lens.',
      },
      {
        id: 'editorial',
        name: 'Editorial portrait',
        medium: 'image',
        ar: '3:4',
        prompt:
          'Editorial studio portrait of [person], dramatic side light and deep shadows, coloured gel backdrop in [colour], fashion magazine styling, 85mm lens, fine detail.',
      },
      {
        id: 'team',
        name: 'Team portrait',
        medium: 'image',
        ar: '1:1',
        prompt:
          'Clean company team portrait of [person] on a bright white background, friendly natural smile, even soft light, casual smart clothing, consistent framing for a team page.',
      },
    ],
  },
  {
    id: 'web',
    name: 'Web design',
    icon: 'frame',
    blurb:
      'Six UI concepts as images: a hero, a footer, testimonials, a dashboard, a game screen and a gallery.',
    items: [
      {
        id: 'web-hero',
        name: 'Hero section',
        medium: 'image',
        ar: '16:9',
        prompt:
          'High-fidelity website hero section UI for [product], dark theme, large confident headline, short subheading, primary and secondary buttons, product screenshot on the right, precise grid and crisp typography, desktop screenshot.',
      },
      {
        id: 'web-footer',
        name: 'Footer',
        medium: 'image',
        ar: '16:9',
        prompt:
          'Website footer UI for [brand]: four link columns, newsletter sign-up field, social icons and small print, minimal dark theme, generous spacing, crisp typography, desktop screenshot.',
      },
      {
        id: 'web-testimonial',
        name: 'Testimonial',
        medium: 'image',
        ar: '16:9',
        prompt:
          'Testimonial section UI for the [product] website: three customer quote cards with avatars, names, roles and star ratings, clean light theme, soft shadows, desktop screenshot.',
      },
      {
        id: 'web-dashboard',
        name: 'Dashboard',
        medium: 'image',
        ar: '16:9',
        prompt:
          'SaaS analytics dashboard UI for [product]: left sidebar navigation, KPI cards, line and bar charts, recent activity table, dark theme, precise spacing and alignment, desktop screenshot.',
      },
      {
        id: 'web-game',
        name: 'Game UI',
        medium: 'image',
        ar: '16:9',
        prompt:
          'Game UI screen for a [genre] game: inventory grid with item icons, character stats panel, quest log, ornate themed frame, readable typography, polished HUD details.',
      },
      {
        id: 'web-gallery',
        name: 'Gallery',
        medium: 'image',
        ar: '16:9',
        prompt:
          'Image gallery page UI for [brand]: masonry grid of photographs, filter chips along the top, minimal header with search, light theme, refined typography, desktop screenshot.',
      },
    ],
  },
  {
    id: 'website',
    name: 'Website',
    icon: 'terminal',
    blurb:
      'Working HTML pages written by Claude or GPT: a landing page, a portfolio and a pricing page to preview and download.',
    items: [
      {
        id: 'site-landing',
        name: 'Landing page',
        medium: 'code',
        prompt:
          'A one-page website for [product], which [what it does] for [audience]. Hero with a headline and sign-up button, three feature sections, testimonials, pricing and a footer. Dark theme, accent colour [colour], responsive, smooth scrolling.',
      },
      {
        id: 'site-portfolio',
        name: 'Portfolio',
        medium: 'code',
        prompt:
          'A portfolio website for [name], a [role]. Intro with a short bio, a grid of six projects with hover states, an about section and a contact form. Minimal light theme, large type, responsive.',
      },
      {
        id: 'site-pricing',
        name: 'Pricing page',
        medium: 'code',
        prompt:
          'A pricing page for [product] with three plans ([plan names]), a monthly and yearly toggle, a feature comparison table and an FAQ accordion. Clean light theme, responsive.',
      },
    ],
  },
  {
    id: 'posts',
    name: 'Social posts',
    icon: 'at',
    blurb:
      'Posts, threads and video captions written for X, Threads, LinkedIn, Instagram, TikTok and YouTube, shown exactly as each one shows them: links, threads, pictures and videos included.',
    items: [
      {
        id: 'post-x',
        name: 'X post',
        medium: 'code',
        format: 'post',
        prompt:
          'An X post announcing [what you made] for [who it is for]. Lead with the hook in the first line, make one point, and end with [link]. Under 280 characters.',
      },
      {
        id: 'post-x-thread',
        name: 'X thread',
        medium: 'code',
        format: 'post',
        prompt:
          'An X thread of [5] posts about [topic]. The first post is the hook and says what the thread gives; each post after it makes one point and stands on its own; the last asks people to [follow, reply or try it at link]. Each under 280 characters.',
      },
      {
        id: 'post-threads',
        name: 'Threads post',
        medium: 'code',
        format: 'post',
        prompt:
          'A Threads post about [topic], warm and conversational, ending on a question that invites replies. Under 500 characters.',
      },
      {
        id: 'post-linkedin',
        name: 'LinkedIn post',
        medium: 'code',
        format: 'post',
        prompt:
          'A LinkedIn post about [a lesson, a launch or a milestone]. A one-line hook before the fold, short paragraphs with a blank line between them, one concrete story or number, and a question to close. Three hashtags at most.',
      },
      {
        id: 'post-instagram',
        name: 'Instagram post',
        medium: 'code',
        format: 'post',
        prompt:
          'An Instagram post about [topic], with the pictures wired in. A caption whose first line is the hook, a few short lines after it, "link in bio" for [link], and three to five hashtags at the end.',
      },
      {
        id: 'post-tiktok',
        name: 'TikTok caption',
        medium: 'code',
        format: 'post',
        prompt:
          'A TikTok caption for my video about [topic], with the video wired in. One or two punchy lines and three hashtags.',
      },
      {
        id: 'post-youtube',
        name: 'YouTube video',
        medium: 'code',
        format: 'post',
        prompt:
          'The YouTube title and description for my video about [topic], with the thumbnail wired in. A title under 60 characters, a description whose first two lines carry the hook and [link], then what the video covers. Also a pinned comment with the links.',
      },
      {
        id: 'post-youtube-short',
        name: 'YouTube Short',
        medium: 'code',
        format: 'post',
        prompt:
          'A YouTube Short title for my vertical video about [topic], with the video wired in. One line that makes people stay, under 60 characters.',
      },
      {
        id: 'post-youtube-post',
        name: 'YouTube post',
        medium: 'code',
        format: 'post',
        prompt:
          'A YouTube community post for my channel about [topic], with a picture or a poll: a few friendly sentences and a question that gets comments.',
      },
    ],
  },
  {
    id: '3d',
    name: '3D generation',
    icon: 'cube',
    blurb:
      'Textured GLB models from a prompt: a character ready to rig, a hero prop, a product and a vehicle.',
    items: [
      {
        id: '3d-character',
        name: 'Character',
        medium: '3d',
        prompt:
          'Game-ready stylised character: [description], standing in a neutral A-pose, full body, clean silhouette, hand-painted textures.',
      },
      {
        id: '3d-prop',
        name: 'Hero prop',
        medium: '3d',
        prompt:
          'A single hero prop: [object], worn [material] with fine surface detail, realistic PBR textures, centred, no base.',
      },
      {
        id: '3d-product',
        name: 'Product',
        medium: '3d',
        prompt:
          'Product model of [product]: accurate proportions, [material and finish], crisp edges and clean topology, ready for a studio render.',
      },
      {
        id: '3d-vehicle',
        name: 'Vehicle',
        medium: '3d',
        prompt:
          'Low-poly stylised [vehicle], chunky proportions, bright flat colours, game-ready, wheels separate from the body.',
      },
    ],
  },
  {
    id: 'brand',
    name: 'Brand identity',
    icon: 'palette',
    blurb:
      'A brand board, packaging, a social post and merch, so a new identity can be judged in context.',
    items: [
      {
        id: 'brand-board',
        name: 'Brand board',
        medium: 'image',
        ar: '16:9',
        prompt:
          'Brand identity board for [brand], a [category] company: logo lockup, colour palette swatches with hex codes, a typography specimen, a pattern and two photography samples, arranged on a clean grid like a presentation slide.',
      },
      {
        id: 'brand-pack',
        name: 'Packaging',
        medium: 'image',
        ar: '4:3',
        prompt:
          'Packaging design for [product] by [brand]: a box and a bottle on a [colour] seamless backdrop, logo and label typography visible, soft studio light, photoreal packshot.',
      },
      {
        id: 'brand-social',
        name: 'Social post',
        medium: 'image',
        ar: '3:4',
        prompt:
          'Social media post for [brand] announcing [news]: bold headline "[Headline]", one product image, brand colours [colours], clean layout with generous margins.',
      },
      {
        id: 'brand-merch',
        name: 'Merch',
        medium: 'image',
        ar: '3:4',
        prompt:
          'Merch mockup for [brand]: a heavyweight tote bag and t-shirt printed with the logo, folded on a concrete surface, natural light, editorial product photo.',
      },
    ],
  },
  {
    id: 'logo',
    name: 'Logo explorations',
    icon: 'spark',
    blurb:
      'Four directions for a mark side by side: a wordmark, a monogram, a symbol and a mascot.',
    items: [
      {
        id: 'logo-wordmark',
        name: 'Wordmark',
        medium: 'image',
        ar: '1:1',
        prompt:
          'Logo design: a clean wordmark reading "[Brand]" in a custom geometric sans-serif, tight kerning, one colour [colour] on an off-white background, flat vector, centred, no mockup.',
      },
      {
        id: 'logo-monogram',
        name: 'Monogram',
        medium: 'image',
        ar: '1:1',
        prompt:
          'Logo design: a monogram of the letters "[AB]" interlocked inside a [circle or shield], bold balanced strokes, flat vector, one colour on white, centred, generous margin.',
      },
      {
        id: 'logo-symbol',
        name: 'Symbol',
        medium: 'image',
        ar: '1:1',
        prompt:
          'Logo design: an abstract symbol for [brand], a company that [what it does], built from simple geometric shapes, legible at 16 px, flat vector in [colour] on white, centred.',
      },
      {
        id: 'logo-mascot',
        name: 'Mascot',
        medium: 'image',
        ar: '1:1',
        prompt:
          'Mascot logo for [brand]: a friendly [animal] character, bold outlines, two flat colours, sticker style on white, centred, simple enough to embroider.',
      },
    ],
  },
];
