export interface Question {
  id: string;
  q: string;
  choices: string[];
  answer: number;
}

const raw: Array<[string, string[], number]> = [
  ['Which planet has the most known moons?', ['Earth', 'Mars', 'Saturn', 'Mercury'], 2],
  ['How many sides does a hexagon have?', ['5', '6', '7', '8'], 1],
  ['What is the largest ocean on Earth?', ['Atlantic', 'Indian', 'Arctic', 'Pacific'], 3],
  ['Which gas do plants absorb from the air?', ['Oxygen', 'Carbon dioxide', 'Helium', 'Nitrogen'], 1],
  ['What is the boiling point of water at sea level in °C?', ['90', '100', '110', '120'], 1],
  ['How many minutes are in a day?', ['1,240', '1,440', '1,640', '2,400'], 1],
  ['Which is the smallest prime number?', ['0', '1', '2', '3'], 2],
  ['What is the capital of Japan?', ['Osaka', 'Kyoto', 'Tokyo', 'Sapporo'], 2],
  ['Which animal is the largest mammal?', ['African elephant', 'Blue whale', 'Giraffe', 'Orca'], 1],
  ['How many players are on a soccer team on the field?', ['9', '10', '11', '12'], 2],
  ['What is 12 × 12?', ['124', '134', '144', '154'], 2],
  ['Which continent is the Sahara Desert on?', ['Asia', 'Africa', 'Australia', 'South America'], 1],
  ['What is the chemical symbol for gold?', ['Gd', 'Go', 'Au', 'Ag'], 2],
  ['How many strings does a standard guitar have?', ['4', '5', '6', '7'], 2],
  ['Which planet is known as the Red Planet?', ['Venus', 'Mars', 'Jupiter', 'Neptune'], 1],
  ['How many continents are there?', ['5', '6', '7', '8'], 2],
  ['What is the hardest natural substance?', ['Gold', 'Iron', 'Diamond', 'Quartz'], 2],
  ['Which language has the most native speakers?', ['English', 'Spanish', 'Mandarin Chinese', 'Hindi'], 2],
  ['How many hours are in a week?', ['148', '168', '178', '186'], 1],
  ['What is the tallest mountain above sea level?', ['K2', 'Kilimanjaro', 'Everest', 'Denali'], 2],
  ['Which organ pumps blood through the body?', ['Liver', 'Lungs', 'Heart', 'Kidney'], 2],
  ['What is the freezing point of water in °F?', ['0', '32', '45', '100'], 1],
  ['How many legs does a spider have?', ['6', '8', '10', '12'], 1],
  ['Which country gifted the Statue of Liberty to the USA?', ['UK', 'Spain', 'France', 'Italy'], 2],
  ['What is the longest river in South America?', ['Paraná', 'Amazon', 'Orinoco', 'Magdalena'], 1],
  ['How many bits are in a byte?', ['4', '8', '16', '32'], 1],
  ['Which metal is liquid at room temperature?', ['Mercury', 'Lead', 'Tin', 'Zinc'], 0],
  ['What is the square root of 81?', ['7', '8', '9', '11'], 2],
  ['How many days are in a leap year?', ['364', '365', '366', '367'], 2],
  ['Which planet is closest to the Sun?', ['Venus', 'Mercury', 'Earth', 'Mars'], 1],
  ['What color do you get by mixing blue and yellow?', ['Purple', 'Orange', 'Green', 'Brown'], 2],
  ['How many zeros are in one million?', ['5', '6', '7', '9'], 1],
  ['Which is the largest planet in our solar system?', ['Saturn', 'Jupiter', 'Neptune', 'Uranus'], 1],
  ['What is the main language of Brazil?', ['Spanish', 'Portuguese', 'French', 'English'], 1],
  ['How many sides does a triangle have?', ['2', '3', '4', '5'], 1],
  ['What is 15% of 200?', ['15', '20', '30', '45'], 2],
  ['Which bird is known for mimicking human speech?', ['Owl', 'Parrot', 'Eagle', 'Penguin'], 1],
  ['How many teeth does a typical adult human have?', ['28', '30', '32', '36'], 2],
  ['What is the capital of Canada?', ['Toronto', 'Vancouver', 'Ottawa', 'Montreal'], 2],
  ['Which shape has four equal sides and four right angles?', ['Rhombus', 'Square', 'Trapezoid', 'Kite'], 1],
];

export const QUESTIONS: Question[] = raw.map(([q, choices, answer], i) => ({
  id: `q${i + 1}`,
  q,
  choices,
  answer,
}));

export function pickQuestion(exclude: Set<string>): Question {
  const pool = QUESTIONS.filter((x) => !exclude.has(x.id));
  const list = pool.length ? pool : QUESTIONS;
  return list[Math.floor(Math.random() * list.length)];
}
