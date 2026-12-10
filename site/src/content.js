// All the words on the page live here, so you can change them without touching the animation code.
//
// `spot`    – where Mari stands for that section, as a fraction of the screen width (0 = left, 1 = right).
// `emotion` – what Mari does when he arrives: wave | happy | excited | thinking | point | nod | shy
// `say`     – the speech bubble lines, shown one after another.

export const NAME = 'Mari'

// The opening "video" that plays when the page loads.
export const intro = [
  { emotion: 'wave', say: 'Hi! 👋', hold: 2.6 },
  { emotion: 'happy', say: `I'm ${NAME}. Nice to meet you!`, hold: 2.8 },
  { emotion: 'excited', say: 'I\'m so glad you came by! 😄', hold: 2.6 },
  { emotion: 'point', say: 'Scroll down, I\'ll walk you around ↓', hold: 3.2 },
]

export const sections = [
  {
    id: 'home',
    spot: 0.68,
    emotion: 'wave',
    say: ['Hi again! 👋', 'Scroll down, I\'ll walk you around ↓'],
    kicker: 'Welcome',
    title: `Hi, I'm ${NAME}.`,
    body: 'This is my little corner of the internet. Stay a while, scroll slowly, and I will walk you through everything.',
  },
  {
    id: 'about',
    spot: 0.26,
    emotion: 'happy',
    say: ['This part is about me 😊', 'I like making things people enjoy.'],
    kicker: 'About me',
    title: 'A bit about who I am',
    body: 'I am curious, friendly and I love learning new things. I enjoy turning ideas into something you can see, touch and use, and I care about doing the small details well.',
  },
  {
    id: 'work',
    spot: 0.72,
    emotion: 'thinking',
    say: ['Hmm, what do I do all day? 🤔', 'Let me think… oh right, all of this!'],
    kicker: 'What I do',
    title: 'Things I work on',
    cards: [
      { title: 'Design', text: 'Simple, clean layouts that are easy to read and pleasant to look at.' },
      { title: 'Building', text: 'Websites and small apps that work well on phones and computers.' },
      { title: '3D & motion', text: 'Characters and little animations, like the one walking next to you.' },
    ],
  },
  {
    id: 'journey',
    spot: 0.28,
    emotion: 'excited',
    say: ['Look how far we\'ve come! 🎉', 'Every step counts.'],
    kicker: 'My journey',
    title: 'One step at a time',
    steps: [
      { year: 'Start', text: 'Picked up my first project and could not stop.' },
      { year: 'Growing', text: 'Learned by building, breaking and fixing things.' },
      { year: 'Today', text: 'Making friendly, useful things for real people.' },
    ],
  },
  {
    id: 'contact',
    spot: 0.7,
    emotion: 'shy',
    say: ['Want to say hello? 🙈', 'I would really like that!'],
    kicker: 'Say hello',
    title: 'Let\'s talk',
    body: 'Have an idea, a question, or just want to say hi? Send me a message and I will get back to you.',
    cta: 'Send a message',
  },
]

// Short lines Mari says while he is walking between sections.
export const walkingLines = ['Follow me!', 'This way…', 'Almost there!', 'Come on! 🚶']
