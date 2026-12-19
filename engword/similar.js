/* 뜻이 비슷한 단어 묶음 — 단어를 더 넣고 싶으면 이 파일만 고치면 됩니다.
 * (뜻 글자가 똑같은 단어는 여기에 안 적어도 자동으로 비슷한 단어로 봅니다)
 *
 * SAME: 서로 바꿔 써도 되는 단어. 같이 안 나오고, 철자 쓰기·말하기에서 정답으로 인정
 * NEAR: 헷갈리지만 뜻이 다른 단어. 같이 안 나오기만 하고, 정답으로 인정하지는 않음 */
'use strict';

const SIMILAR_SAME = `
happy, glad, good, pleasant
nervous, worried
great, wonderful, excellent
father, dad
mother, mom
woman, lady
pretty, beautiful
slim, thin, skinny
big, large
small, little, tiny
wavy, curly
bright, cheerful
wise, clever
fun, funny, interesting
chat, talk
say, tell, speak, talk
laugh, smile
make, build
hold, catch
put, set
rest, relax
choose, pick
sunny, clear
cold, freezing
hope, wish
town, downtown
road, street, way
in, inside
stone, rock
Yes., OK
`;

const SIMILAR_NEAR = `
good, great, well, wonderful, excellent, Fine!
happy, excited, exciting
alone, lonely
sad, gloomy, upset
angry, upset, bad
scared, terrified, nervous, worried
baby, child, kid
brother, sister, sibling
man, gentleman, boy
woman, lady, girl
person, people
live, life
work, job
pretty, beautiful, cute, handsome
fool, foolish
kind, gentle, polite
chat, talk, talkative
promise, appointment
gather, meeting
music, musician
dog, puppy
cat, kitty
chicken, hen
sheep, lamb
toy, doll, puppet, teddy bear
skates, inline skates
puzzle, cube puzzle
jump, jump rope
picture, picture frame
wash, clean
lock, close
schedule, plan
question, problem
learn, study
remember, memorize
group, team
usually, often, sometimes, always
past, last, ago
sun, sunny
cloud, cloudy
wind, windy
rain, rainy
snow, snowy
fog, foggy
storm, stormy
cool, chilly, cold, freezing
hot, warm
run, jogging, marathon, race
race, match
gym, stadium
practice, try
clothes, dress
shoes, sneakers, boots
act, actor, actress
sing, singer
science, scientist
art, artist
doctor, dentist, vet
slow, slowly
sick, ill, hurt, pain
shop, market, department store
restaurant, cafe
earth, world, land
round, circle
Hello!, Hi!, Hey!, Good afternoon!, Bye!
near, neighborhood
far, away, off
next, side, by
in, into, inside
out, outside
front, ahead
stop, finish, end
sit, seat
all, every, everyone, most
few, some
some, any
something, anything, what
different, other, another
not, never
this, these, it
that, those, it
money, coin, dollar
weigh, weight, scale
hill, mountain
tree, plant, wood
grass, field
grow, raise
hit, knock, kick
give, lend
bring, carry
really, very
with, together
speak, speech
`;

const similarSets = text => text.trim().split('\n')
  .map(l => new Set(l.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)));
const SAME_SETS = similarSets(SIMILAR_SAME);
const NEAR_SETS = similarSets(SIMILAR_NEAR);

const inSameSet = (sets, a, b) => {
  const x = a.en.toLowerCase(), y = b.en.toLowerCase();
  return x === y || sets.some(s => s.has(x) && s.has(y));
};
/* "(수가) 많은" / "(양이) 많은"처럼 괄호 설명과 ~ 표시를 뺀 뜻 */
const bareKo = s => s.replace(/\([^)]*\)/g, '').replace(/[~!.]/g, '').replace(/\s+/g, ' ').trim();

/* 정답으로 인정해도 되는가 */
const isSameMeaning = (a, b) => a.ko.some(k => b.ko.includes(k)) || inSameSet(SAME_SETS, a, b);

/* 한 게임이나 한 문제의 보기에 같이 나오면 헷갈리는가 */
function isSimilar(a, b) {
  if (isSameMeaning(a, b) || inSameSet(NEAR_SETS, a, b)) return true;
  const kb = b.ko.map(bareKo);
  return a.ko.some(k => { const x = bareKo(k); return x && kb.includes(x); });
}

/* 비슷한 단어는 한 번만 나오게 n개를 고른다. 모자라면 남은 단어로 채운다 */
function pickDistinct(list, n) {
  const picked = [], rest = [];
  for (const w of list) (picked.length < n && !picked.some(p => isSimilar(p, w)) ? picked : rest).push(w);
  return picked.concat(rest).slice(0, n);
}
