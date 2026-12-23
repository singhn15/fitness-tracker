type Exercise = { name: string; amount: string };

/** Bodyweight only. A new level every four plan steps. */
const LEVELS: { about: string; exercises: Exercise[] }[] = [
  {
    about: "2 rounds. Stop each set with a few good repetitions left.",
    exercises: [
      { name: "Squats", amount: "10" }, { name: "Glute bridges", amount: "12" }, { name: "Calf raises, both legs", amount: "15" },
      { name: "Step-ups on a stair or sturdy chair", amount: "8 each leg" }, { name: "Plank", amount: "20 seconds" }, { name: "Side plank", amount: "15 seconds each side" },
    ],
  },
  {
    about: "3 rounds. Slow on the way down.",
    exercises: [
      { name: "Split squats", amount: "8 each leg" }, { name: "Glute bridges, 2-second hold", amount: "12" }, { name: "Calf raises, up on two legs, down on one", amount: "8 each leg" },
      { name: "Step-ups on a stair or sturdy chair", amount: "10 each leg" }, { name: "Plank", amount: "35 seconds" }, { name: "Side plank", amount: "25 seconds each side" },
    ],
  },
  {
    about: "3 rounds. Wear a loaded backpack if it feels easy.",
    exercises: [
      { name: "Split squats, back foot raised", amount: "8 each leg" }, { name: "Single-leg glute bridges", amount: "8 each leg" }, { name: "Single-leg calf raises", amount: "10 each leg" },
      { name: "Step-ups with a slow lower", amount: "10 each leg" }, { name: "Plank, lifting one foot at a time", amount: "40 seconds" }, { name: "Side plank", amount: "35 seconds each side" },
    ],
  },
];

export const strengthLevel = (stage: number) => LEVELS[Math.min(LEVELS.length - 1, Math.floor(stage / 4))];
