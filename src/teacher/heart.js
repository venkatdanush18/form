// The heart lesson, written by hand and checked against the articles listed below. Each step names the
// parts it is about and the stretch of blood flow that is shown while it is explained.
import { HEART_QUESTIONS } from './heart-questions.js';

const SOURCES = {
  heart: { title: 'Heart', url: 'https://en.wikipedia.org/wiki/Heart' },
  cycle: { title: 'Cardiac cycle', url: 'https://en.wikipedia.org/wiki/Cardiac_cycle' },
  sounds: { title: 'Heart sounds', url: 'https://en.wikipedia.org/wiki/Heart_sounds' },
  lungs: { title: 'Pulmonary circulation', url: 'https://en.wikipedia.org/wiki/Pulmonary_circulation' },
  coronary: { title: 'Coronary circulation', url: 'https://en.wikipedia.org/wiki/Coronary_circulation' },
};

const STEPS = [
  { title: 'Two pumps in one', parts: null, flow: null, source: 'heart',
    simple: 'Your heart is two pumps side by side. The right side sends blood to the lungs to pick up oxygen. The left side sends it to the rest of the body. Blue beads show blood that is low in oxygen, and red beads show blood that is full of it.',
    school: 'The heart is a double pump. The right side receives blood that is low in oxygen, shown in blue, and pumps it to the lungs. The left side receives blood that is rich in oxygen, shown in red, and pumps it to the body. Real blood is never blue. It is dark red when it is low in oxygen.',
    expert: 'The right and left hearts work in series. The right ventricle drives the pulmonary circuit at low pressure, and the left ventricle drives the systemic circuit at high pressure. Over time both sides must pump the same volume, about 5.25 litres a minute in an average adult at rest. Blue and red here are a teaching convention.' },
  { title: 'Blood returns from the body', parts: /vena cava|(?:wall|cavity) of right atrium/i, flow: ['right-superior', 'right-inferior'], source: 'heart',
    simple: 'Blood that has given its oxygen to the body comes back through two big veins, one from above and one from below. They empty into the first room of the heart, the right atrium.',
    school: 'The superior vena cava brings blood back from the head, arms and chest. The inferior vena cava brings it back from the belly and legs. Both empty into the right atrium, which fills up while the ventricles are squeezing.',
    expert: 'Systemic venous return enters the right atrium through the two venae cavae, and blood from the heart muscle itself returns through the coronary sinus. No valve fully closes the openings of the venae cavae, so right atrial pressure is passed back into the large veins.' },
  { title: 'Through the first valve', parts: /tricuspid|cavity of right (?:atrium|ventricle)/i, flow: ['right-valve'], source: 'cycle',
    simple: 'A door called the tricuspid valve opens, and blood drops into the right ventricle. The door only opens one way, so blood cannot go back.',
    school: 'When the ventricle relaxes, its pressure drops below the pressure in the atrium, so the tricuspid valve is pushed open. Most of the blood flows in by itself. Near the end, the atrium contracts and pushes in the last part.',
    expert: 'Filling happens in diastole. Rapid early filling is followed by a slow phase, and atrial systole adds the final portion. The three tricuspid cusps are tied by chordae tendineae to the papillary muscles, which tense in systole so the cusps cannot turn inside out into the atrium.' },
  { title: 'Off to the lungs', parts: /pulmonary (?:trunk|artery|valve)|cusp of pulmonary|(?:cavity of right|wall of) ventricle/i, flow: ['right-out-left', 'right-out-right'], source: 'lungs',
    simple: 'The right ventricle squeezes. The first door shuts and a second door opens, and the blood shoots out towards both lungs.',
    school: 'The right ventricle contracts. The rising pressure shuts the tricuspid valve and opens the pulmonary valve, so blood goes up the pulmonary trunk. The trunk splits into two pulmonary arteries, one for each lung. These are arteries because they lead away from the heart, even though their blood is low in oxygen.',
    expert: 'Pulmonary artery pressure is normally only about 25 over 8 millimetres of mercury, because the lung circulation has a low resistance. That is why the right ventricle has a thinner wall than the left. The pulmonary valve is semilunar: its three cusps have no chordae and are closed by blood falling back against them.' },
  { title: 'Back from the lungs with oxygen', parts: /pulmonary vein|(?:wall|cavity) of left atrium/i, flow: ['left-left-superior', 'left-left-inferior', 'left-right-superior', 'left-right-inferior'], source: 'heart',
    simple: 'In the lungs the blood drops off waste gas and picks up fresh oxygen. Now it comes back to the heart, to a room on the left called the left atrium.',
    school: 'In the lungs, carbon dioxide leaves the blood and oxygen enters it. The blood then returns through the pulmonary veins, usually four of them, into the left atrium. These are the veins that carry blood rich in oxygen.',
    expert: 'Gas exchange takes place by diffusion between the alveoli and the pulmonary capillaries. Usually two pulmonary veins from each lung drain into the left atrium, at the back of the heart. They have no valves, so left atrial pressure is passed back to the lung capillaries.' },
  { title: 'Into the strongest chamber', parts: /mitral|cavity of left (?:atrium|ventricle)/i, flow: ['left-valve'], source: 'heart',
    simple: 'Another one-way door, the mitral valve, opens. Blood fills the left ventricle, the strongest part of the heart.',
    school: 'Blood passes through the mitral valve into the left ventricle. This valve has two main flaps instead of three. The left ventricle has a much thicker wall than the right one, because it has to push blood around the whole body.',
    expert: 'The mitral valve is the only heart valve with two cusps, anterior and posterior, held by chordae from two papillary muscles. The left ventricle fills at the same time as the right one: the steps in this lesson follow one drop of blood, but both sides work together in every beat.' },
  { title: 'Out to the whole body', parts: /aorta|cusp of aortic|aortic valve|(?:cavity of left|wall of) ventricle/i, flow: ['left-out'], source: 'heart',
    simple: 'The left ventricle squeezes hard. Blood rushes out through the aorta, the biggest artery you have, and travels to every part of your body.',
    school: 'The left ventricle contracts, the mitral valve shuts and the aortic valve opens. Each beat sends about 70 millilitres of blood into the aorta, and its branches carry the blood to every organ.',
    expert: 'After a short phase with all valves shut, left ventricular pressure passes aortic pressure and the aortic valve opens. Stroke volume averages about 70 millilitres. When the ventricle relaxes, blood falling back closes the aortic valve, and the elastic aorta keeps blood moving between beats.' },
  { title: 'What makes the lub-dub', parts: /tricuspid|mitral|cusp of|aortic valve|pulmonary valve/i, flow: null, source: 'sounds', sound: true,
    simple: 'The lub-dub you hear is the sound of doors closing. Lub is the first pair of valves. Dub is the second pair.',
    school: 'The first sound, lub, comes from the tricuspid and mitral valves closing as the ventricles start to squeeze. The second sound, dub, comes from the pulmonary and aortic valves closing as the ventricles relax. Turn the sound on to hear it in time with this model.',
    expert: 'S1 marks the start of ventricular systole, with mitral and tricuspid closure. S2 marks its end, with aortic and pulmonary closure. The gap from S1 to S2 is systole, which is shorter than diastole at resting rates. Turbulent flow through a narrow or leaking valve adds a murmur.' },
  { title: 'The heart feeds itself first', parts: /coronary|conus artery/i, flow: null, source: 'coronary',
    simple: 'The heart is a muscle, so it needs oxygen too. These thin arteries wrap around it and bring it fresh blood.',
    school: 'The coronary arteries branch off at the very start of the aorta and spread over the heart. They bring oxygen to the heart muscle. If one gets blocked, the muscle it feeds runs short of oxygen. That is a heart attack.',
    expert: 'The left and right coronary arteries arise just above the aortic valve. Most flow to the left ventricle happens in diastole, because contracting muscle squeezes the vessels inside it. About 70 percent of people are right-dominant, which means the right coronary artery supplies the posterior interventricular artery.' },
];

export const isHeart = (components) => /cavity of left ventricle/i.test(components.map((part) => part.name).join('|')) && components.length < 90;

export function heartSteps(components) {
  return STEPS.map((step) => ({ ...step, question: HEART_QUESTIONS[step.title], text: step.school, checked: true, source: SOURCES[step.source], parts: step.parts ? components.filter((part) => step.parts.test(part.name)).map((part) => part.id) : [] }))
    .filter((step, index) => step.parts.length || !STEPS[index].parts);
}
