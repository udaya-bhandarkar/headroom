// Shops and services Headroom can recognise from what you type or import, and where each logo sits in logos.webp.
// One per line: website | usual category | names. The first name is the proper one, a name starting with = must be the whole
// note (so "hiking boots" isn't Boots), and scripts/logos.py redraws logos.webp from this list, in this order.
const LIST = `
tfl.gov.uk|transport|TfL,transport for london,tfl travel,oyster,london underground,tube,santander cycles
trainline.com|transport|Trainline,the trainline,thetrainline
nationalrail.co.uk|transport|National Rail
lner.co.uk|transport|LNER
gwr.com|transport|GWR,great western railway
avantiwestcoast.co.uk|transport|Avanti West Coast,avanti
southeasternrailway.co.uk|transport|Southeastern
southwesternrailway.com|transport|South Western Railway,sw railway,swr
southernrailway.com|transport|Southern Railway
thameslinkrailway.com|transport|Thameslink
greateranglia.co.uk|transport|Greater Anglia
northernrailway.co.uk|transport|Northern Railway,northern rail
tpexpress.co.uk|transport|TransPennine Express,transpennine
scotrail.co.uk|transport|ScotRail
c2c-online.co.uk|transport|c2c
heathrowexpress.com|transport|Heathrow Express
gatwickexpress.com|transport|Gatwick Express
stanstedexpress.com|transport|Stansted Express
railcard.co.uk|transport|Railcard
uber.com|transport|Uber,uber trip
bolt.eu|transport|Bolt,=bolt ride
free-now.com|transport|FreeNow,free now
addisonlee.com|transport|Addison Lee
citymapper.com|transport|Citymapper
li.me|transport|Lime,=lime ride,=lime bike
zipcar.com|transport|Zipcar
nationalexpress.com|transport|National Express
ca.megabus.com|transport|Megabus
flixbus.co.uk|transport|FlixBus
stagecoachbus.com|transport|Stagecoach
firstbus.co.uk|transport|First Bus
arrivabus.co.uk|transport|Arriva
shell.co.uk|transport|=Shell,shell petrol,shell fuel
bp.com|transport|=BP,bp petrol,bp fuel
esso.co.uk|transport|Esso
texaco.co.uk|transport|Texaco
ringgo.co.uk|transport|RingGo
justpark.com|transport|JustPark
ncp.co.uk|transport|NCP
paybyphone.co.uk|transport|PayByPhone
halfords.com|transport|Halfords
kwik-fit.com|transport|Kwik Fit
theaa.com|transport|The AA,=aa
rac.co.uk|transport|=RAC,rac breakdown
gov.uk|transport|DVLA,vehicle tax,car tax
tesco.com|groceries|Tesco
about.sainsburys.co.uk|groceries|Sainsbury’s,sainsburys,sainsbury,sainsbury s
asda.com|groceries|Asda
morrisons.com|groceries|Morrisons
waitrose.com|groceries|Waitrose
aldi.co.uk|groceries|Aldi
lidl.co.uk|groceries|Lidl
marksandspencer.com|groceries|M&S,marks and spencer,marks spencer,m s simply food
coop.co.uk|groceries|Co-op,co op,coop,co operative
iceland.co.uk|groceries|=Iceland,iceland foods
ocado.com|groceries|Ocado
costco.co.uk|groceries|Costco
spar.co.uk|groceries|=Spar,spar store
hellofresh.co.uk|groceries|HelloFresh,hello fresh
gousto.co.uk|groceries|Gousto
hollandandbarrett.com|health|Holland & Barrett,holland and barrett,holland barrett
wholefoodsmarket.com|groceries|Whole Foods,whole foods market
getir.com|groceries|Getir
gopuff.com|groceries|Gopuff
walmart.com|groceries|Walmart
mcdonalds.com|eating|McDonald’s,mcdonalds,mcdonald,mcdonald s,mcd
burgerking.co.uk|eating|Burger King
kfc.co.uk|eating|KFC
subway.com|eating|=Subway,subway sandwich
greggs.com|eating|Greggs
pret.co.uk|eating|Pret,pret a manger
starbucks.co.uk|eating|Starbucks
costa.co.uk|eating|Costa,costa coffee
caffenero.com|eating|Caffè Nero,caffe nero,cafe nero
gails.com|eating|Gail’s,gails,gail s bakery,gails bakery
blacksheepcoffee.co.uk|eating|Black Sheep Coffee
itsu.com|eating|itsu
wasabi.uk.com|eating|Wasabi
wagamama.com|eating|Wagamama
nandos.co.uk|eating|Nando’s,nandos,nando s
leon.co|eating|=Leon
fiveguys.co.uk|eating|Five Guys
shakeshack.co.uk|eating|Shake Shack
honestburgers.co.uk|eating|Honest Burgers
dishoom.com|eating|Dishoom
pizzaexpress.com|eating|Pizza Express
pizzahut.co.uk|eating|Pizza Hut
dominos.co.uk|eating|Domino’s,dominos,domino s
papajohns.co.uk|eating|Papa John’s,papa johns,papa john s
francomanca.co.uk|eating|Franco Manca
chipotle.co.uk|eating|Chipotle
tacobell.com|eating|Taco Bell
timhortons.co.uk|eating|Tim Hortons
krispykreme.co.uk|eating|Krispy Kreme
jdwetherspoon.com|eating|Wetherspoon,wetherspoons,jd wetherspoon,spoons
deliveroo.co.uk|eating|Deliveroo
ubereats.com|eating|Uber Eats,ubereats
just-eat.co.uk|eating|Just Eat,justeat
toogoodtogo.com|eating|Too Good To Go
doordash.com|eating|DoorDash
swiggy.com|eating|Swiggy
zomato.com|eating|Zomato
amazon.co.uk|shopping|Amazon,amzn,amazon marketplace,amznmktplace,amzn mktp
ebay.co.uk|shopping|eBay
argos.co.uk|shopping|Argos
johnlewis.com|shopping|John Lewis
ikea.com|shopping|IKEA
currys.co.uk|shopping|Currys
apple.com|shopping|=Apple,apple store
samsung.com|shopping|Samsung
next.co.uk|shopping|=Next,next retail
primark.com|shopping|Primark
hm.com|shopping|H&M,h m
zara.com|shopping|Zara
uniqlo.com|shopping|Uniqlo
asos.com|shopping|ASOS
boohoo.com|shopping|Boohoo
shein.co.uk|shopping|Shein
temu.com|shopping|Temu
etsy.com|shopping|Etsy
vinted.co.uk|shopping|Vinted
depop.com|shopping|Depop
nike.com|shopping|Nike
adidas.co.uk|shopping|Adidas
jdsports.co.uk|shopping|JD Sports
sportsdirect.com|shopping|Sports Direct
decathlon.co.uk|shopping|Decathlon
tkmaxx.com|shopping|TK Maxx,tkmaxx,tk max
gap.co.uk|shopping|=Gap
levi.com|shopping|Levi’s,levis,levi s
newlook.com|shopping|New Look
riverisland.com|shopping|River Island
selfridges.com|shopping|Selfridges
harrods.com|shopping|Harrods
muji.eu|shopping|Muji
flyingtiger.com|shopping|Flying Tiger
wilko.com|shopping|Wilko
bmstores.co.uk|shopping|B&M,b m stores,b m bargains
poundland.co.uk|shopping|Poundland
diy.com|shopping|B&Q,b q
screwfix.com|shopping|Screwfix
homebase.co.uk|shopping|Homebase
dunelm.com|shopping|Dunelm
aliexpress.com|shopping|AliExpress
paypal.com|other|PayPal
klarna.com|other|Klarna
boots.com|health|=Boots,boots pharmacy,boots chemist,boots uk
onlinedoctor.superdrug.com|health|Superdrug
nhs.uk|health|NHS
puregym.com|health|PureGym,pure gym
thegymgroup.com|health|The Gym Group,gym group
davidlloyd.co.uk|health|David Lloyd
virginactive.co.uk|health|Virgin Active
nuffieldhealth.com|health|Nuffield Health,nuffield
better.org.uk|health|=Better,better gym,better leisure
specsavers.co.uk|health|Specsavers
visionexpress.com|health|Vision Express
bupa.com|health|Bupa
vitality.co.uk|health|Vitality
strava.com|health|Strava
headspace.com|health|Headspace
calm.com|health|=Calm
odeon.co.uk|fun|Odeon
myvue.com|fun|=Vue,vue cinema,vue cinemas
cineworld.co.uk|fun|Cineworld
picturehouses.com|fun|Picturehouse,picturehouses
everymancinema.com|fun|Everyman
ticketmaster.co.uk|fun|Ticketmaster
eventbrite.co.uk|fun|Eventbrite
dice.fm|fun|=Dice
waterstones.com|fun|Waterstones
whsmith.co.uk|fun|WHSmith,wh smith
steampowered.com|fun|=Steam,steam games,steam purchase,steampowered
playstation.com|fun|PlayStation,=psn,playstation network
xbox.com|fun|Xbox
nintendo.com|fun|Nintendo
lego.com|fun|Lego
game.co.uk|fun|=Game
national-lottery.co.uk|fun|National Lottery
netflix.com|subs|Netflix
spotify.com|subs|Spotify
youtube.com|subs|YouTube,youtube premium
disneyplus.com|subs|Disney+,disney plus,disneyplus,=disney
primevideo.com|subs|Prime Video,amazon prime,amazon video
tv.apple.com|subs|Apple TV,apple tv plus
music.apple.com|subs|Apple Music
icloud.com|subs|iCloud,apple com bill,apple one,itunes
nowtv.com|subs|NOW TV,nowtv
audible.co.uk|subs|Audible
chatgpt.com|subs|ChatGPT,openai
claude.ai|subs|Claude,anthropic
microsoft.com|subs|Microsoft,office 365,microsoft 365
google.com|subs|Google,google one,google play,google storage
adobe.com|subs|Adobe
dropbox.com|subs|Dropbox
github.com|subs|GitHub
notion.so|subs|Notion
figma.com|subs|Figma
canva.com|subs|Canva
linkedin.com|subs|LinkedIn
duolingo.com|subs|Duolingo
nytimes.com|subs|New York Times,nytimes
ft.com|subs|Financial Times
theguardian.com|subs|The Guardian,=guardian
economist.com|subs|The Economist
patreon.com|subs|Patreon
twitch.tv|subs|Twitch
tvlicensing.co.uk|utilities|TV Licence,tv licensing,tv license
britishgas.co.uk|utilities|British Gas
octopus.energy|utilities|Octopus Energy,octopus
edfenergy.com|utilities|EDF,edf energy
eonnext.com|utilities|E.ON,e on,eon,e on next,eon next
ovoenergy.com|utilities|OVO,ovo energy
scottishpower.co.uk|utilities|Scottish Power,scottishpower
thameswater.co.uk|utilities|Thames Water
severntrent.com|utilities|Severn Trent
unitedutilities.com|utilities|United Utilities
bt.com|utilities|=BT,bt broadband,bt group,british telecom
ee.co.uk|utilities|=EE,ee limited,ee mobile
o2.co.uk|utilities|=O2,o2 mobile,telefonica
vodafone.de|utilities|Vodafone
three.co.uk|utilities|=Three,three mobile,h3g,hutchison 3g
giffgaff.com|utilities|giffgaff,giff gaff
lebara.co.uk|utilities|Lebara
smarty.co.uk|utilities|=Smarty,smarty mobile
voxi.co.uk|utilities|Voxi
tescomobile.com|utilities|Tesco Mobile
virginmedia.com|utilities|Virgin Media
sky.com|utilities|=Sky,sky digital,sky tv,sky broadband,sky mobile
hyperoptic.com|utilities|Hyperoptic
communityfibre.co.uk|utilities|Community Fibre
talktalk.co.uk|utilities|TalkTalk,talk talk
plus.net|utilities|Plusnet
britishairways.com|travel|British Airways
easyjet.com|travel|easyJet,easy jet
ryanair.com|travel|Ryanair
jet2.com|travel|Jet2
wizzair.com|travel|Wizz Air,wizzair
tui.co.uk|travel|TUI
emirates.com|travel|Emirates
qatarairways.com|travel|Qatar Airways
airindia.com|travel|Air India
goindigo.in|travel|IndiGo
virginatlantic.com|travel|Virgin Atlantic
lufthansa.com|travel|Lufthansa
klm.com|travel|KLM
eurostar.com|travel|Eurostar
airbnb.co.uk|travel|Airbnb
booking.com|travel|Booking.com,booking com
expedia.co.uk|travel|Expedia
hotels.com|travel|Hotels.com,hotels com
skyscanner.net|travel|Skyscanner
trip.com|travel|Trip.com,trip com
premierinn.com|travel|Premier Inn
travelodge.co.uk|travel|Travelodge
hilton.com|travel|Hilton
marriott.com|travel|Marriott
hostelworld.com|travel|Hostelworld
justgiving.com|gifts|JustGiving
gofundme.com|gifts|GoFundMe
moonpig.com|gifts|Moonpig
notonthehighstreet.com|gifts|Not On The High Street
interflora.co.uk|gifts|Interflora
oxfam.org.uk|gifts|Oxfam
monzo.com|other|Monzo
starlingbank.com|other|Starling
revolut.com|other|Revolut
wise.com|other|=Wise,transferwise,wise transfer
barclays.co.uk|other|Barclays
hsbc.co.uk|other|HSBC
lloydsbank.com|other|Lloyds
natwest.com|other|NatWest
santander.co.uk|other|Santander
nationwide.co.uk|other|Nationwide
halifax.co.uk|other|Halifax
americanexpress.com|other|American Express,amex
postoffice.co.uk|other|Post Office
royalmail.com|other|Royal Mail
evri.com|other|Evri
timpson.co.uk|other|Timpson
aviva.co.uk|other|Aviva
admiral.com|other|=Admiral,admiral insurance
directline.com|other|Direct Line
openrent.co.uk|housing|OpenRent
spareroom.co.uk|housing|SpareRoom
rightmove.co.uk|housing|Rightmove`
const plain = (v: string) => v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()
export type Brand = { at: number; name: string; cat: string }
const loose = new Map<string, Brand>(), whole = new Map<string, Brand>()
export const BRANDS = LIST.trim().split('\n').map((line, at): Brand => {
  const [, cat, names] = line.split('|'), all = names.split(','), brand = { at, cat, name: all[0].replace('=', '') }
  for (const n of all) (n.startsWith('=') ? whole : loose).set(plain(n), brand)
  return brand
})
/** Words banks add around a shop's name. */
const FILLER = /\b(?:\d+|www|com|co|uk|gb|gbr|ltd|limited|plc|stores?|london|card|payment|contactless)\b/g
const seen = new Map<string, Brand | null>()
/** The shop a note names, if it's one we have a logo for. The longest name wins, so "Uber Eats" isn't Uber. */
export function brandOf(note: string): Brand | null {
  if (seen.has(note)) return seen.get(note)!
  const words = plain(note).split(' '), rest = words.join(' ').replace(FILLER, '').replace(/ +/g, ' ').trim()
  let hit = whole.get(words.join(' ')) ?? whole.get(rest) ?? null
  for (let n = Math.min(4, words.length); n && !hit; n--) for (let i = 0; i + n <= words.length && !hit; i++) hit = loose.get(words.slice(i, i + n).join(' ')) ?? null
  if (seen.size > 5000) seen.clear()
  seen.set(note, hit)
  return hit
}

const EVERYDAY = ['groceries', 'eating'], known = BRANDS.toSorted((a, b) => +EVERYDAY.includes(b.cat) - +EVERYDAY.includes(a.cat)).map(b => b.name)
/** The full name for what has been typed so far, or nothing: one used before, newest first, then a shop we know, everyday ones first. */
export function complete(typed: string, used: string[]): string {
  const start = (v: string) => v.toLowerCase().replaceAll("'", '’'), t = start(typed), fits = (n: string) => n.length > typed.length && start(n).startsWith(t)
  if (t.trim().length < 2) return ''
  // A bank's wording, like "TESCO STORES 3214", is offered as the shop.
  for (const n of used) if (fits(n)) { const shop = brandOf(n)?.name; return shop && start(shop) === t ? '' : shop && fits(shop) ? shop : n }
  return known.some(n => start(n) === t) ? '' : known.find(fits) ?? ''
}
