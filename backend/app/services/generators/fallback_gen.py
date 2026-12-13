import random
import uuid
from typing import Dict, List, Any

from app.models.challenge import normalize_category, normalize_difficulty


STROOP_COLOR_MAP: Dict[str, str] = {
    "RED": "#EF4444",
    "BLUE": "#3B82F6",
    "GREEN": "#22C55E",
    "YELLOW": "#EAB308",
    "PURPLE": "#A855F7",
    "ORANGE": "#F97316",
    "CYAN": "#06B6D4",
    "PINK": "#EC4899",
}

STROOP_TIERS: Dict[str, Dict[str, Any]] = {
    "beginner": {"colors": ["RED", "BLUE", "GREEN", "YELLOW"], "time_limit": 30},
    "easy": {"colors": ["RED", "BLUE", "GREEN", "YELLOW"], "time_limit": 25},
    "medium": {"colors": ["RED", "BLUE", "GREEN", "YELLOW", "PURPLE", "ORANGE"], "time_limit": 20},
    "hard": {"colors": ["RED", "BLUE", "GREEN", "YELLOW", "PURPLE", "ORANGE", "CYAN", "PINK"], "time_limit": 15},
    "expert": {"colors": ["RED", "BLUE", "GREEN", "YELLOW", "PURPLE", "ORANGE", "CYAN", "PINK"], "time_limit": 12},
}

WORD_BANK: Dict[str, List[Dict[str, str]]] = {
    "beginner": [
        {"word": "DAWN", "hint": "First light of the morning."},
        {"word": "WAKE", "hint": "To stop sleeping."},
        {"word": "MIND", "hint": "Where thoughts and memories live."},
        {"word": "TIME", "hint": "Measured in seconds, minutes, and hours."},
        {"word": "STAR", "hint": "Shines brightly in the night sky."},
        {"word": "MOON", "hint": "Earth's natural satellite."},
        {"word": "BLUE", "hint": "The color of a clear daytime sky."},
        {"word": "GOLD", "hint": "A precious yellow metal."},
    ],
    "easy": [
        {"word": "ALARM", "hint": "Rings to wake you up on schedule."},
        {"word": "BRAIN", "hint": "The organ responsible for thinking."},
        {"word": "FOCUS", "hint": "Concentrated mental attention."},
        {"word": "LIGHT", "hint": "Opposite of darkness."},
        {"word": "CLOCK", "hint": "Device that displays the current time."},
        {"word": "DREAM", "hint": "Stories your mind creates while asleep."},
        {"word": "SPARK", "hint": "A tiny flash of fire or inspiration."},
        {"word": "QUIET", "hint": "Making little or no noise."},
    ],
    "medium": [
        {"word": "MORNING", "hint": "The early part of the day."},
        {"word": "CLARITY", "hint": "The quality of being clear and sharp."},
        {"word": "BALANCE", "hint": "An even distribution of weight or effort."},
        {"word": "SUNRISE", "hint": "When the sun appears above the horizon."},
        {"word": "PATTERN", "hint": "A repeated decorative or logical design."},
        {"word": "ROUTINE", "hint": "A regular sequence of daily habits."},
        {"word": "CRYSTAL", "hint": "A clear, structured mineral solid."},
        {"word": "HORIZON", "hint": "Where the sky seems to meet the earth."},
    ],
    "hard": [
        {"word": "COGNITIVE", "hint": "Relating to mental processes like memory and logic."},
        {"word": "AWAKENING", "hint": "The act of waking up or becoming aware."},
        {"word": "ATTENTION", "hint": "Notice taken of someone or something."},
        {"word": "PRECISION", "hint": "The quality of being exact and accurate."},
        {"word": "STRATEGY", "hint": "A careful plan of action to achieve a goal."},
        {"word": "MOMENTUM", "hint": "The impetus gained by steady movement."},
        {"word": "SPECTRUM", "hint": "A band of colors produced by splitting light."},
        {"word": "DISCIPLINE", "hint": "Consistent self-control and training."},
    ],
    "expert": [
        {"word": "PERCEPTION", "hint": "How the brain interprets sensory input."},
        {"word": "EQUILIBRIUM", "hint": "A state of complete physical or mental balance."},
        {"word": "CHRONOTYPE", "hint": "Natural inclination toward sleeping at certain times."},
        {"word": "RESILIENCE", "hint": "Capacity to recover quickly from difficulties."},
        {"word": "ALGORITHMIC", "hint": "Following a step-by-step computational procedure."},
        {"word": "SYNAPTIC", "hint": "Relating to junctions between nerve cells."},
        {"word": "METACOGNITION", "hint": "Awareness and understanding of your own thought processes."},
        {"word": "CONSCIOUS", "hint": "Fully awake and aware of one's surroundings."},
    ],
}

LOGIC_BANK: Dict[str, List[Dict[str, Any]]] = {
    "beginner": [
        {
            "title": "Syllogism Check",
            "prompt": "If all roses are flowers and all flowers need water, do roses need water?",
            "options": ["Yes", "No", "Only at night", "Cannot be determined"],
            "correct_answer": "Yes",
            "hints": ["Follow the chain: roses -> flowers -> need water."],
        },
        {
            "title": "Transitive Order",
            "prompt": "If A is taller than B, and B is taller than C, who is the shortest?",
            "options": ["A", "B", "C", "A and B"],
            "correct_answer": "C",
            "hints": ["Order them from tallest to shortest: A > B > C."],
        },
        {
            "title": "Day After Tomorrow",
            "prompt": "If today is Monday, what day is the day after tomorrow?",
            "options": ["Tuesday", "Wednesday", "Thursday", "Friday"],
            "correct_answer": "Wednesday",
            "hints": ["Tomorrow is Tuesday; add one more day."],
        },
        {
            "title": "Odd One Out",
            "prompt": "Which item does NOT belong in this group: Apple, Banana, Carrot, Mango?",
            "options": ["Apple", "Banana", "Carrot", "Mango"],
            "correct_answer": "Carrot",
            "hints": ["Three of them are fruits; one is a root vegetable."],
        },
    ],
    "easy": [
        {
            "title": "Race Position",
            "prompt": "You are running a race and you overtake the person in 2nd place. What place are you in now?",
            "options": ["1st", "2nd", "3rd", "4th"],
            "correct_answer": "2nd",
            "hints": ["You took their spot, not the leader's spot."],
        },
        {
            "title": "Boolean Gate",
            "prompt": "If X is True and Y is False, what is (X AND Y) OR X?",
            "options": ["True", "False", "Null", "Undefined"],
            "correct_answer": "True",
            "hints": ["Evaluate (True AND False) first -> False, then False OR True."],
        },
        {
            "title": "Calendar Logic",
            "prompt": "How many months in a standard year have at least 30 days?",
            "options": ["7", "10", "11", "12"],
            "correct_answer": "11",
            "hints": ["Only February has fewer than 30 days."],
        },
        {
            "title": "Family Relation",
            "prompt": "Maya's father has 3 daughters: April, May, and who is the third?",
            "options": ["June", "Maya", "July", "Mary"],
            "correct_answer": "Maya",
            "hints": ["Re-read the very first two words of the prompt."],
        },
    ],
    "medium": [
        {
            "title": "Contrapositive",
            "prompt": "Statement: 'If it rains, the street gets wet.' The street is dry. What MUST be true?",
            "options": ["It did not rain", "It rained lightly", "It will rain soon", "Nothing can be concluded"],
            "correct_answer": "It did not rain",
            "hints": ["If P implies Q, then NOT Q implies NOT P."],
        },
        {
            "title": "Clock Angle",
            "prompt": "What is the smaller angle (in degrees) between the hour and minute hands at 3:00?",
            "options": ["45", "60", "90", "120"],
            "correct_answer": "90",
            "hints": ["A full clock circle is 360 degrees; 3 hours is one quarter of 12."],
        },
        {
            "title": "Socks in the Dark",
            "prompt": "A drawer has 6 black socks and 6 white socks. Minimum socks to pull in the dark to guarantee a matching pair?",
            "options": ["2", "3", "6", "7"],
            "correct_answer": "3",
            "hints": ["By the pigeonhole principle, there are only 2 colors."],
        },
        {
            "title": "Set Deduction",
            "prompt": "All coders drink coffee. Some artists are coders. Which statement MUST be true?",
            "options": [
                "Some artists drink coffee",
                "All artists drink coffee",
                "No artists drink coffee",
                "All coffee drinkers are artists",
            ],
            "correct_answer": "Some artists drink coffee",
            "hints": ["The artists who are coders must follow the rule for coders."],
        },
    ],
    "hard": [
        {
            "title": "Knights and Knaves",
            "prompt": "Knights always tell the truth; knaves always lie. Alex says: 'I am a knave.' Could Alex be a knight or a knave?",
            "options": ["Knight", "Knave", "Neither — it is a paradox", "Both"],
            "correct_answer": "Neither — it is a paradox",
            "hints": ["A knight cannot lie and say they are a knave; a knave cannot truthfully admit it."],
        },
        {
            "title": "Lily Pad Doubling",
            "prompt": "A patch of lily pads doubles in size every day. It covers the whole lake on day 48. On which day was it half full?",
            "options": ["Day 24", "Day 46", "Day 47", "Day 36"],
            "correct_answer": "Day 47",
            "hints": ["Work backward one day from full coverage."],
        },
        {
            "title": "Widget Machines",
            "prompt": "If 5 machines take 5 minutes to make 5 widgets, how many minutes do 100 machines take to make 100 widgets?",
            "options": ["1", "5", "20", "100"],
            "correct_answer": "5",
            "hints": ["Find how long 1 machine takes to make 1 widget."],
        },
        {
            "title": "Light Switch Puzzle",
            "prompt": "Three boxes are labeled Apples, Oranges, and Mixed — ALL labels are wrong. You pick 1 fruit from 'Mixed' and get an Apple. What is in the box labeled 'Oranges'?",
            "options": ["Apples", "Oranges", "Mixed", "Cannot tell"],
            "correct_answer": "Mixed",
            "hints": ["'Mixed' must actually be Apples; 'Oranges' cannot be Oranges or Apples."],
        },
    ],
    "expert": [
        {
            "title": "Handshake Theorem",
            "prompt": "At a meeting of 6 people, everyone shakes hands with everyone else exactly once. How many handshakes occur?",
            "options": ["12", "15", "18", "30"],
            "correct_answer": "15",
            "hints": ["Use n*(n-1)/2 with n = 6."],
        },
        {
            "title": "Truth Table",
            "prompt": "For boolean variables P and Q, when is (P -> Q) FALSE?",
            "options": ["P is True, Q is False", "P is False, Q is True", "Both False", "Both True"],
            "correct_answer": "P is True, Q is False",
            "hints": ["An implication only fails when a true premise leads to a false conclusion."],
        },
        {
            "title": "Weighing Coins",
            "prompt": "You have 9 identical-looking coins, one of which is heavier. Minimum weighings on a balance scale to guarantee finding it?",
            "options": ["1", "2", "3", "4"],
            "correct_answer": "2",
            "hints": ["Divide into three groups of 3 coins each."],
        },
        {
            "title": "Monty Hall Choice",
            "prompt": "In the Monty Hall problem (3 doors, 1 prize, host opens 1 empty door), what is your probability of winning if you SWITCH?",
            "options": ["1/3", "1/2", "2/3", "3/4"],
            "correct_answer": "2/3",
            "hints": ["You win by switching whenever your initial pick (2/3 chance) was a goat."],
        },
    ],
}

RIDDLES_BANK: Dict[str, List[Dict[str, Any]]] = {
    "beginner": [
        {
            "title": "Musical Keys",
            "prompt": "What has keys that open no locks?",
            "correct_answer": "piano",
            "hints": ["You play music on it."],
        },
        {
            "title": "Silent Hands",
            "prompt": "What has hands and a face, but cannot clap or smile?",
            "correct_answer": "clock",
            "hints": ["It hangs on a wall or sits on a nightstand."],
        },
        {
            "title": "Wet When Drying",
            "prompt": "What gets wetter the more it dries?",
            "correct_answer": "towel",
            "hints": ["You use it right after a shower."],
        },
        {
            "title": "Full of Holes",
            "prompt": "What is full of holes yet still holds water?",
            "correct_answer": "sponge",
            "hints": ["Found near a kitchen sink."],
        },
    ],
    "easy": [
        {
            "title": "Voice Without Mouth",
            "prompt": "I speak without a mouth and hear without ears. I have no body, but I come alive with wind. What am I?",
            "correct_answer": "echo",
            "hints": ["Shout in a canyon and you will hear it."],
        },
        {
            "title": "Cities Without People",
            "prompt": "I have cities, but no houses. I have mountains, but no trees. I have water, but no fish. What am I?",
            "correct_answer": "map",
            "hints": ["Travelers use it to navigate."],
        },
        {
            "title": "Tall When Young",
            "prompt": "I am tall when I am young, and I am short when I am old. What am I?",
            "correct_answer": "candle",
            "hints": ["It melts as it burns."],
        },
        {
            "title": "Constant Follower",
            "prompt": "Only one color, but not one size; stuck at the bottom, yet easily flies; present in sun, but not in rain. What am I?",
            "correct_answer": "shadow",
            "hints": ["Look at the ground on a sunny day."],
        },
    ],
    "medium": [
        {
            "title": "Left Behind",
            "prompt": "The more of them you take, the more you leave behind. What are they?",
            "correct_answer": "footsteps",
            "hints": ["Think about walking on a sandy beach."],
        },
        {
            "title": "Fragile Word",
            "prompt": "What is so fragile that saying its name breaks it?",
            "correct_answer": "silence",
            "hints": ["Making any sound destroys it."],
        },
        {
            "title": "Corner Traveler",
            "prompt": "What can travel around the whole world while staying in a single corner?",
            "correct_answer": "stamp",
            "hints": ["Placed on the top-right corner of an envelope."],
        },
        {
            "title": "Hungry Flame",
            "prompt": "Feed me and I live; give me water and I die. What am I?",
            "correct_answer": "fire",
            "hints": ["It produces heat and light."],
        },
    ],
    "hard": [
        {
            "title": "More You Have",
            "prompt": "The more of this there is, the less you see. What is it?",
            "correct_answer": "darkness",
            "hints": ["Opposite of light."],
        },
        {
            "title": "Always Ahead",
            "prompt": "What is always in front of you but can never be seen?",
            "correct_answer": "future",
            "hints": ["It hasn't happened yet."],
        },
        {
            "title": "Light as a Feather",
            "prompt": "I am light as a feather, yet even the strongest person cannot hold me for five minutes. What am I?",
            "correct_answer": "breath",
            "hints": ["Your lungs need it constantly."],
        },
        {
            "title": "Running Without Legs",
            "prompt": "I have a bed but never sleep, a mouth but never speak, and I run but never walk. What am I?",
            "correct_answer": "river",
            "hints": ["It flows toward the sea."],
        },
    ],
    "expert": [
        {
            "title": "Devours All Things",
            "prompt": "This thing all things devours: birds, beasts, trees, flowers; gnaws iron, bites steel; grinds hard stones to meal. What is it?",
            "correct_answer": "time",
            "hints": ["A classic riddle from J.R.R. Tolkien's The Hobbit."],
        },
        {
            "title": "Single Eye",
            "prompt": "I have a single eye, yet I cannot see a thing. What am I?",
            "correct_answer": "needle",
            "hints": ["Used with thread for sewing."],
        },
        {
            "title": "Reverse Reflection",
            "prompt": "If you drop me I am sure to crack, but give me a smile and I will always smile back. What am I?",
            "correct_answer": "mirror",
            "hints": ["Made of reflective glass."],
        },
        {
            "title": "Endless Space",
            "prompt": "I have keys, space, and allow you to enter, yet you can never go outside through me. What am I?",
            "correct_answer": "keyboard",
            "hints": ["You type on it every day."],
        },
    ],
}

TRIVIA_BANK: Dict[str, List[Dict[str, Any]]] = {
    "beginner": [
        {
            "title": "Earth's Continents",
            "prompt": "How many continents are there on Earth?",
            "options": ["5", "6", "7", "8"],
            "correct_answer": "7",
            "hints": ["Asia, Africa, North America, South America, Antarctica, Europe, Australia."],
        },
        {
            "title": "The Red Planet",
            "prompt": "Which planet in our solar system is known as the Red Planet?",
            "options": ["Venus", "Mars", "Jupiter", "Saturn"],
            "correct_answer": "Mars",
            "hints": ["It is the 4th planet from the Sun."],
        },
        {
            "title": "Water Formula",
            "prompt": "What is the chemical formula for water?",
            "options": ["CO2", "H2O", "O2", "NaCl"],
            "correct_answer": "H2O",
            "hints": ["Two hydrogen atoms and one oxygen atom."],
        },
        {
            "title": "Largest Ocean",
            "prompt": "Which is the largest ocean on Earth?",
            "options": ["Atlantic", "Indian", "Arctic", "Pacific"],
            "correct_answer": "Pacific",
            "hints": ["It lies between Asia and the Americas."],
        },
    ],
    "easy": [
        {
            "title": "Human Bones",
            "prompt": "Approximately how many bones are in an adult human body?",
            "options": ["106", "206", "306", "256"],
            "correct_answer": "206",
            "hints": ["Just over two hundred."],
        },
        {
            "title": "Speed of Light",
            "prompt": "Which travels faster: light or sound?",
            "options": ["Sound", "Light", "Both equal", "Depends on gravity"],
            "correct_answer": "Light",
            "hints": ["You see lightning before you hear thunder."],
        },
        {
            "title": "Gas Plants Absorb",
            "prompt": "Which gas do plants primarily absorb from the atmosphere during photosynthesis?",
            "options": ["Oxygen", "Nitrogen", "Carbon Dioxide", "Argon"],
            "correct_answer": "Carbon Dioxide",
            "hints": ["Its chemical symbol is CO2."],
        },
        {
            "title": "Capital of Japan",
            "prompt": "What is the capital city of Japan?",
            "options": ["Kyoto", "Osaka", "Tokyo", "Seoul"],
            "correct_answer": "Tokyo",
            "hints": ["Hosted the 2020 Summer Olympics."],
        },
    ],
    "medium": [
        {
            "title": "Chemical Symbol for Gold",
            "prompt": "What is the chemical symbol for Gold on the periodic table?",
            "options": ["Gd", "Go", "Ag", "Au"],
            "correct_answer": "Au",
            "hints": ["Comes from the Latin word 'aurum'."],
        },
        {
            "title": "Powerhouse of the Cell",
            "prompt": "Which organelle is known as the powerhouse of the cell?",
            "options": ["Ribosome", "Nucleus", "Mitochondria", "Golgi body"],
            "correct_answer": "Mitochondria",
            "hints": ["It generates most of the cell's ATP."],
        },
        {
            "title": "Binary Base",
            "prompt": "What is the decimal value of the binary number 1010?",
            "options": ["8", "10", "12", "14"],
            "correct_answer": "10",
            "hints": ["8 + 0 + 2 + 0."],
        },
        {
            "title": "Longest River",
            "prompt": "Which river flows through Egypt into the Mediterranean Sea?",
            "options": ["Amazon", "Nile", "Danube", "Yangtze"],
            "correct_answer": "Nile",
            "hints": ["Ancient Egyptian civilization flourished along its banks."],
        },
    ],
    "hard": [
        {
            "title": "Sleep Hormone",
            "prompt": "Which hormone produced by the pineal gland regulates the sleep-wake cycle?",
            "options": ["Cortisol", "Dopamine", "Melatonin", "Insulin"],
            "correct_answer": "Melatonin",
            "hints": ["Its production increases in darkness."],
        },
        {
            "title": "HTTP Status",
            "prompt": "Which HTTP status code indicates 'Too Many Requests' (rate limiting)?",
            "options": ["401", "403", "429", "503"],
            "correct_answer": "429",
            "hints": ["It is in the 4xx client error range, near 430."],
        },
        {
            "title": "Hardest Mineral",
            "prompt": "Which mineral ranks 10 (the highest) on the Mohs hardness scale?",
            "options": ["Quartz", "Topaz", "Corundum", "Diamond"],
            "correct_answer": "Diamond",
            "hints": ["Pure crystallized carbon."],
        },
        {
            "title": "Moon's Gravity",
            "prompt": "Gravity on the Moon is roughly what fraction of Earth's gravity?",
            "options": ["1/2", "1/4", "1/6", "1/10"],
            "correct_answer": "1/6",
            "hints": ["Astronauts weigh about six times less on the Moon."],
        },
    ],
    "expert": [
        {
            "title": "REM Sleep Stage",
            "prompt": "What does the acronym REM stand for in sleep neuroscience?",
            "options": [
                "Rapid Eye Movement",
                "Resting Energy Mode",
                "Rhythmic Encephalon Motion",
                "Recursive EEG Modulation",
            ],
            "correct_answer": "Rapid Eye Movement",
            "hints": ["Most vivid dreaming occurs during this stage."],
        },
        {
            "title": "Circadian Pacemaker",
            "prompt": "Which brain region acts as the master circadian clock in mammals?",
            "options": ["Amygdala", "Suprachiasmatic Nucleus", "Cerebellum", "Medulla"],
            "correct_answer": "Suprachiasmatic Nucleus",
            "hints": ["Located in the hypothalamus, abbreviated SCN."],
        },
        {
            "title": "Absolute Zero",
            "prompt": "What is absolute zero in degrees Celsius (rounded to the nearest integer)?",
            "options": ["-100", "-273", "-373", "-459"],
            "correct_answer": "-273",
            "hints": ["0 Kelvin equals -273.15 °C."],
        },
        {
            "title": "Time Complexity",
            "prompt": "What is the average time complexity of binary search on a sorted array of n elements?",
            "options": ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
            "correct_answer": "O(log n)",
            "hints": ["Each comparison cuts the search space in half."],
        },
    ],
}


def _scramble_word(word: str) -> str:
    letters = list(word.upper())
    if len(letters) <= 1:
        return "".join(letters)
    for _ in range(20):
        shuffled = letters[:]
        random.shuffle(shuffled)
        candidate = "".join(shuffled)
        if candidate != word.upper():
            return candidate
    # Deterministic fallback: rotate by 1
    return word[1:].upper() + word[0].upper()


class FallbackChallengeGenerator:
    def generate(self, category: str = "math", difficulty: str = "medium") -> dict:
        cat = normalize_category(category, default="math") or "math"
        diff = normalize_difficulty(difficulty, default="medium") or "medium"

        dispatch = {
            "math": self.generate_math,
            "logic": self.generate_logic,
            "memory": self.generate_memory,
            "stroop": self.generate_stroop,
            "word": self.generate_word,
            "pattern": self.generate_pattern,
            "riddles": self.generate_riddles,
            "trivia": self.generate_trivia,
        }
        generator = dispatch.get(cat, self.generate_math)
        return generator(diff)

    @staticmethod
    def _base(category: str, difficulty: str, title: str, prompt: str, correct_answer: str, time_limit_seconds: int, hints: List[str], **extra: Any) -> dict:
        payload: Dict[str, Any] = {
            "_id": f"fallback-{uuid.uuid4()}",
            "title": title,
            "category": category,
            "difficulty": difficulty,
            "prompt": prompt,
            "correct_answer": str(correct_answer),
            "time_limit_seconds": time_limit_seconds,
            "hints": hints,
            "source": "procedural",
        }
        payload.update(extra)
        return payload

    @classmethod
    def generate_math(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"

        if diff == "beginner":
            a = random.randint(5, 25)
            b = random.randint(2, 15)
            op = random.choice(["+", "-"])
            if op == "-" and b > a:
                a, b = b, a
            answer = a + b if op == "+" else a - b
            prompt = f"Solve: {a} {op} {b} = ?"
            hints = [f"Break {b} into smaller steps to {'add to' if op == '+' else 'subtract from'} {a}."]
            time_limit = 60
        elif diff == "easy":
            op = random.choice(["+", "-", "*"])
            if op == "*":
                a, b = random.randint(3, 12), random.randint(3, 12)
                answer = a * b
                prompt = f"Solve: {a} × {b} = ?"
                hints = [f"Think of {a} groups of {b}."]
            else:
                a, b = random.randint(18, 65), random.randint(10, 45)
                if op == "-" and b > a:
                    a, b = b, a
                answer = a + b if op == "+" else a - b
                prompt = f"Solve: {a} {op} {b} = ?"
                hints = ["Work with the tens place first, then the ones place."]
            time_limit = 55
        elif diff == "medium":
            variant = random.choice(["mul", "add_sub", "parens"])
            if variant == "mul":
                a, b = random.randint(12, 24), random.randint(4, 12)
                answer = a * b
                prompt = f"Solve: {a} × {b} = ?"
                hints = [f"Split {a} into 10 + {a - 10}, multiply each by {b}, and add."]
            elif variant == "parens":
                a, b, c = random.randint(4, 15), random.randint(3, 12), random.randint(2, 7)
                answer = (a + b) * c
                prompt = f"Solve: ({a} + {b}) × {c} = ?"
                hints = [f"Add {a} + {b} first, then multiply by {c}."]
            else:
                a, b = random.randint(45, 140), random.randint(25, 95)
                op = random.choice(["+", "-"])
                answer = a + b if op == "+" else a - b
                prompt = f"Solve: {a} {op} {b} = ?"
                hints = ["Align tens and ones carefully."]
            time_limit = 50
        elif diff == "hard":
            a = random.randint(12, 28)
            b = random.randint(5, 14)
            c = random.randint(12, 60)
            op = random.choice(["+", "-"])
            prod = a * b
            answer = prod + c if op == "+" else prod - c
            prompt = f"Solve: ({a} × {b}) {op} {c} = ?"
            hints = [f"Compute {a} × {b} first, then {'add' if op == '+' else 'subtract'} {c}."]
            time_limit = 45
        else:  # expert
            variant = random.choice(["dual_mul", "square_add"])
            if variant == "dual_mul":
                a, b = random.randint(12, 25), random.randint(6, 15)
                c, d = random.randint(7, 16), random.randint(4, 12)
                answer = (a * b) + (c * d)
                prompt = f"Solve: ({a} × {b}) + ({c} × {d}) = ?"
                hints = [f"Evaluate {a} × {b} and {c} × {d} separately, then sum them."]
            else:
                a = random.randint(11, 22)
                b = random.randint(5, 14)
                c = random.randint(4, 12)
                answer = (a * a) + (b * c)
                prompt = f"Solve: {a}² + ({b} × {c}) = ?"
                hints = [f"First square {a} ({a} × {a}), then add {b} × {c}."]
            time_limit = 40

        return cls._base(
            category="math",
            difficulty=diff,
            title="Mental Arithmetic",
            prompt=prompt,
            correct_answer=str(answer),
            time_limit_seconds=time_limit,
            hints=hints,
        )

    @classmethod
    def generate_logic(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"
        puzzle = random.choice(LOGIC_BANK[diff])
        options = list(puzzle["options"])
        return cls._base(
            category="logic",
            difficulty=diff,
            title=puzzle["title"],
            prompt=puzzle["prompt"],
            correct_answer=puzzle["correct_answer"],
            time_limit_seconds=60 if diff in ("beginner", "easy", "medium") else 50,
            hints=list(puzzle["hints"]),
            options=options,
        )

    @classmethod
    def generate_memory(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"
        tier_cfg = {
            "beginner": {"length": 4, "memorize_seconds": 6, "time_limit": 35, "alnum": False},
            "easy": {"length": 5, "memorize_seconds": 5, "time_limit": 35, "alnum": False},
            "medium": {"length": 6, "memorize_seconds": 5, "time_limit": 40, "alnum": False},
            "hard": {"length": 7, "memorize_seconds": 4, "time_limit": 45, "alnum": False},
            "expert": {"length": 8, "memorize_seconds": 4, "time_limit": 45, "alnum": True},
        }[diff]

        pool = list("0123456789ABCDEFGHJKLMNPQRSTUVWXYZ") if tier_cfg["alnum"] else list("0123456789")
        tokens = [random.choice(pool) for _ in range(tier_cfg["length"])]
        sequence = " ".join(tokens)

        return cls._base(
            category="memory",
            difficulty=diff,
            title="Sequence Recall",
            prompt=f"Memorize this sequence: {sequence}",
            correct_answer=sequence,
            time_limit_seconds=tier_cfg["time_limit"],
            hints=[
                f"There are {tier_cfg['length']} items starting with '{tokens[0]}' and ending with '{tokens[-1]}'."
            ],
            sequence=sequence,
            memorize_seconds=tier_cfg["memorize_seconds"],
            hidden_prompt="Type the sequence you just memorized (space-separated):",
        )

    @classmethod
    def generate_stroop(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"
        cfg = STROOP_TIERS[diff]
        palette = cfg["colors"]

        word = random.choice(palette)
        ink_color = random.choice([c for c in palette if c != word])
        ink_hex = STROOP_COLOR_MAP[ink_color]

        distractors = [c for c in palette if c not in (word, ink_color)]
        random.shuffle(distractors)
        options = [ink_color, word] + distractors[:2]
        random.shuffle(options)

        return cls._base(
            category="stroop",
            difficulty=diff,
            title="Stroop Color Focus",
            prompt="What INK COLOR is this word displayed in?",
            correct_answer=ink_color,
            time_limit_seconds=cfg["time_limit"],
            hints=["Ignore what the letters spell — pick the actual color of the ink."],
            word=word,
            ink_color=ink_color,
            ink_hex=ink_hex,
            options=options,
        )

    @classmethod
    def generate_word(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"
        entry = random.choice(WORD_BANK[diff])
        word = entry["word"].upper()
        scrambled = _scramble_word(word)
        hint_text = entry["hint"]
        time_limit = {"beginner": 45, "easy": 45, "medium": 50, "hard": 55, "expert": 60}[diff]

        return cls._base(
            category="word",
            difficulty=diff,
            title="Word Scramble",
            prompt=f"Unscramble the letters to form a word: {scrambled}",
            correct_answer=word.lower(),
            time_limit_seconds=time_limit,
            hints=[hint_text, f"Starts with '{word[0]}' and has {len(word)} letters."],
            scrambled_word=scrambled,
            letters=list(scrambled),
            hint=hint_text,
        )

    @classmethod
    def generate_pattern(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"

        if diff == "beginner":
            start = random.randint(2, 12)
            step = random.randint(2, 5)
            seq = [start + i * step for i in range(5)]
            answer = start + 5 * step
            hints = [f"Add {step} to each number to get the next one."]
            time_limit = 50
        elif diff == "easy":
            if random.choice([True, False]):
                start = random.randint(10, 40)
                step = random.randint(6, 15)
                seq = [start + i * step for i in range(5)]
                answer = start + 5 * step
                hints = [f"Find the constant difference (+{step}) between consecutive terms."]
            else:
                start = random.randint(1, 5)
                seq = [start * (2 ** i) for i in range(5)]
                answer = start * (2 ** 5)
                hints = ["Each number is double the previous number."]
            time_limit = 45
        elif diff == "medium":
            if random.choice([True, False]):
                start = random.randint(2, 10)
                base_step = random.randint(2, 5)
                seq = [start]
                for i in range(1, 5):
                    seq.append(seq[-1] + base_step * i)
                answer = seq[-1] + base_step * 5
                hints = ["Look at the differences between consecutive numbers — they increase steadily."]
            else:
                offset = random.randint(1, 6)
                seq = [(i + 1) ** 2 + offset for i in range(5)]
                answer = 6 ** 2 + offset
                hints = [f"Compare each term to perfect squares (1, 4, 9, 16, 25) plus {offset}."]
            time_limit = 45
        elif diff == "hard":
            a, b = random.randint(1, 6), random.randint(2, 8)
            seq = [a, b]
            for _ in range(4):
                seq.append(seq[-1] + seq[-2])
            answer = seq[-1] + seq[-2]
            hints = ["Each term is the sum of the two preceding terms (Fibonacci-style)."]
            time_limit = 45
        else:  # expert
            if random.choice([True, False]):
                start = random.randint(2, 6)
                k = random.randint(1, 5)
                seq = [start]
                for _ in range(4):
                    seq.append(seq[-1] * 2 + k)
                answer = seq[-1] * 2 + k
                hints = [f"Double the previous number and add a small constant (+{k})."]
            else:
                a_coef = random.randint(2, 3)
                b_coef = random.randint(1, 4)
                c_coef = random.randint(0, 5)
                seq = [a_coef * (n ** 2) + b_coef * n + c_coef for n in range(1, 6)]
                answer = a_coef * (6 ** 2) + b_coef * 6 + c_coef
                hints = ["Compute the second differences (differences of differences) — they are constant."]
            time_limit = 40

        seq_str = ", ".join(str(x) for x in seq)
        return cls._base(
            category="pattern",
            difficulty=diff,
            title="Number Pattern",
            prompt=f"What number comes next? {seq_str}, ?",
            correct_answer=str(answer),
            time_limit_seconds=time_limit,
            hints=hints,
            sequence=seq,
        )

    @classmethod
    def generate_riddles(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"
        riddle = random.choice(RIDDLES_BANK[diff])
        return cls._base(
            category="riddles",
            difficulty=diff,
            title=riddle["title"],
            prompt=riddle["prompt"],
            correct_answer=riddle["correct_answer"],
            time_limit_seconds=60,
            hints=list(riddle["hints"]),
        )

    @classmethod
    def generate_trivia(cls, difficulty: str = "medium") -> dict:
        diff = normalize_difficulty(difficulty, default="medium") or "medium"
        question = random.choice(TRIVIA_BANK[diff])
        options = list(question["options"])
        return cls._base(
            category="trivia",
            difficulty=diff,
            title=question["title"],
            prompt=question["prompt"],
            correct_answer=question["correct_answer"],
            time_limit_seconds=45,
            hints=list(question["hints"]),
            options=options,
        )


fallback_gen = FallbackChallengeGenerator()
