import type { ArenaSeed } from "../arena-schema";

// Arena set F2, batch 12: mechanics, optics and waves. Original Physcratic problems written on 8 December 2026.
// They have no source PDF and no figures.
const importedOn = "2026-12-08";

export const source12: ArenaSeed[] = [
  {
    id: "arena-parcel-from-a-rising-drone", title: "Parcel from a Rising Drone", topic: "Mechanics", tags: ["Kinematics", "Projectile motion"], importedOn, original: true,
    summary: "A drone that is climbing lets go of a parcel. Find how long the parcel takes to land and how fast it lands.",
    statement: String.raw`Jeff flies a drone straight up at a steady speed $$u$$. When the drone is a height $$h$$ above flat ground, he makes it let go of a small parcel. Ignore air resistance on the parcel and take $$g$$ as the acceleration due to gravity.

## (a)

Find the time from the release until the parcel hits the ground, in terms of $$u$$, $$h$$ and $$g$$.

## (b)

Take $$u=5.5\ \mathrm{m/s}$$, $$h=15\ \mathrm m$$ and $$g=9.8\ \mathrm{m/s^2}$$. Find the time in seconds.

## (c)

With the same values, find the speed of the parcel just before it hits the ground, in metres per second.`,
    solution: String.raw`## (a)

At the moment of release the parcel moves with the drone, so it starts upward at speed $$u$$. From then on only gravity acts. Take up as positive and the ground as zero height:

$$y(t)=h+ut-\tfrac12gt^2.$$

The parcel lands when $$y=0$$:

$$\tfrac12gt^2-ut-h=0,\qquad t=\frac{u\pm\sqrt{u^2+2gh}}{g}.$$

The minus sign gives a negative time, so it is the plus sign.

$$\boxed{t=\frac{u+\sqrt{u^2+2gh}}{g}.}$$

## (b)

$$u^2+2gh=(5.5)^2+2(9.8)(15)=30.25+294=324.25\ \mathrm{m^2/s^2},\qquad \sqrt{324.25}=18.0\ \mathrm{m/s}.$$

$$t=\frac{5.5+18.0}{9.8}\ \mathrm s=2.40\ \mathrm s.$$

$$\boxed{t=2.4\ \mathrm s.}$$

This is longer than $$\sqrt{2h/g}=1.75\ \mathrm s$$ for a parcel dropped from a drone at rest, because the parcel first rises and then falls.

## (c)

Use energy from the release to the ground. The parcel starts with speed $$u$$ and falls a net height $$h$$:

$$\tfrac12v^2=\tfrac12u^2+gh,\qquad v=\sqrt{u^2+2gh}=\sqrt{324.25}\ \mathrm{m/s}.$$

$$\boxed{v=18\ \mathrm{m/s}.}$$

The direction of the starting velocity does not matter for the speed. A parcel thrown down at $$5.5\ \mathrm{m/s}$$ would land just as fast.`,
    hints: {
      a: [
        String.raw`Just after the release the parcel still has the drone’s velocity. Which way is it moving, and how fast?`,
        String.raw`Take up as positive and write the height as $$y(t)=h+ut-\tfrac12gt^2$$. The parcel lands when $$y=0$$.`,
        String.raw`Solve the quadratic $$\tfrac12gt^2-ut-h=0$$ and keep the root with $$t>0$$.`,
      ],
      b: [
        String.raw`Put the numbers into your result from part (a). The units of $$u^2$$ and $$2gh$$ are both $$\mathrm{m^2/s^2}$$.`,
        String.raw`Work out $$\sqrt{u^2+2gh}$$ first. With these numbers it comes out very close to a whole number of metres per second.`,
        String.raw`Add $$u$$ to the square root and divide by $$g=9.8\ \mathrm{m/s^2}$$. Check that the result is longer than the time for a drop from rest.`,
      ],
      c: [
        String.raw`Energy is the quickest route. Only gravity does work on the parcel after the release.`,
        String.raw`Per unit mass the parcel starts with kinetic energy $$\tfrac12u^2$$, and its height drops by $$h$$ overall.`,
        String.raw`Set $$\tfrac12v^2=\tfrac12u^2+gh$$. You already found $$\sqrt{u^2+2gh}$$ in part (b).`,
      ],
    },
  },
  {
    id: "arena-coin-on-a-speeding-turntable", title: "Coin on a Speeding Turntable", topic: "Mechanics", tags: ["Circular motion", "Friction", "Newton’s laws"], importedOn, original: true,
    summary: "A coin rides on a turntable that spins up from rest. Find when friction can no longer hold it and how gently to start.",
    statement: String.raw`A small coin lies on a flat horizontal turntable, a distance $$r$$ from the axis. The turntable starts from rest and speeds up with a constant angular acceleration $$\alpha$$. The coefficient of static friction between the coin and the turntable is $$\mu$$, and $$g$$ is the acceleration due to gravity. Treat the coin as a point and ignore air resistance. Assume $$\alpha$$ is small enough that the coin does not slip at the start.

## (a)

Find the time after the start at which the coin begins to slip, in terms of $$\mu$$, $$g$$, $$r$$ and $$\alpha$$.

## (b)

Take $$r=0.20\ \mathrm m$$, $$\mu=0.25$$, $$\alpha=8.0\ \mathrm{rad/s^2}$$ and $$g=9.8\ \mathrm{m/s^2}$$. Find that time in seconds.

## (c)

Bob wants the coin to stay put until the turntable reaches an angular speed $$\omega_0$$. Assume $$\omega_0$$ is low enough that the coin could stay put at that speed on a turntable turning steadily. Find the largest angular acceleration he can use, in terms of $$\mu$$, $$g$$, $$r$$ and $$\omega_0$$.`,
    solution: String.raw`## (a)

Until it slips, the coin moves on a circle of radius $$r$$ with the turntable. After a time $$t$$ the angular speed is $$\omega=\alpha t$$. The coin’s acceleration has two parts at right angles:

$$a_{\text{tangential}}=r\alpha,\qquad a_{\text{radial}}=r\omega^2=r\alpha^2t^2.$$

Friction is the only horizontal force, so it has to supply both. Static friction can give at most $$\mu mg$$. The coin starts to slip when

$$m\sqrt{(r\alpha)^2+(r\alpha^2t^2)^2}=\mu mg.$$

Square both sides and solve for $$t^4$$:

$$r^2\alpha^4t^4=\mu^2g^2-r^2\alpha^2,\qquad t^4=\frac{1}{\alpha^4}\left(\frac{\mu^2g^2}{r^2}-\alpha^2\right).$$

$$\boxed{t=\frac{1}{\alpha}\left(\frac{\mu^2g^2}{r^2}-\alpha^2\right)^{1/4}.}$$

If $$\alpha\ge\mu g/r$$ the bracket is zero or negative and the coin slips at once, which is why the statement rules that out.

## (b)

$$\frac{\mu g}{r}=\frac{(0.25)(9.8)}{0.20}=12.25\ \mathrm{s^{-2}},\qquad \left(12.25^2-8.0^2\right)^{1/4}=(86.06)^{1/4}=3.046\ \mathrm{s^{-1}}.$$

$$t=\frac{3.046}{8.0}\ \mathrm s=0.381\ \mathrm s.$$

$$\boxed{t=0.38\ \mathrm s.}$$

Leaving out the tangential part would give $$\sqrt{12.25}/8.0=0.44\ \mathrm s$$, which is too late. With a quick start the tangential part matters.

## (c)

The coin is about to slip just as $$\omega$$ reaches $$\omega_0$$. At that moment the radial part is $$r\omega_0^2$$ and the tangential part is still $$r\alpha$$:

$$r^2\alpha^2+r^2\omega_0^4=\mu^2g^2.$$

$$\boxed{\alpha_{\max}=\sqrt{\frac{\mu^2g^2}{r^2}-\omega_0^4}.}$$

A smaller $$\alpha$$ leaves friction to spare at $$\omega_0$$. The square root is real because the statement assumes the coin could stay put at $$\omega_0$$ on a turntable turning steadily, which means $$r\omega_0^2<\mu g$$.`,
    hints: {
      a: [
        String.raw`The coin speeds up along its circle and also needs a pull towards the axis. Friction has to do both jobs at once.`,
        String.raw`Write the two parts of the acceleration, $$r\alpha$$ along the circle and $$r\omega^2$$ towards the axis, with $$\omega=\alpha t$$. They are at right angles.`,
        String.raw`The coin slips when $$\sqrt{(r\alpha)^2+(r\alpha^2t^2)^2}=\mu g$$. Square it and solve for $$t^4$$.`,
      ],
      b: [
        String.raw`Use your formula from part (a). Work out $$\mu g/r$$ first, in $$\mathrm{s^{-2}}$$.`,
        String.raw`Subtract $$\alpha^2=64\ \mathrm{s^{-4}}$$ from $$(\mu g/r)^2$$ and take the fourth root of what is left.`,
        String.raw`Divide that fourth root by $$\alpha=8.0\ \mathrm{rad/s^2}$$ to get the time in seconds.`,
      ],
      c: [
        String.raw`This is part (a) turned round. Now the angular speed at the moment of slipping is given and $$\alpha$$ is unknown.`,
        String.raw`At the limit, the radial part of the acceleration is $$r\omega_0^2$$ and the tangential part is $$r\alpha$$. Their combined size equals $$\mu g$$.`,
        String.raw`Solve $$r^2\alpha^2+r^2\omega_0^4=\mu^2g^2$$ for $$\alpha$$ and take the positive root.`,
      ],
    },
  },
  {
    id: "arena-lens-mirror-and-pool", title: "Lens, Mirror and Pool", topic: "Optics", tags: ["Image formation", "Refraction", "Reflection"], importedOn, original: true,
    summary: "Four short questions on a half covered lens, a lens under water, a moving mirror image and a pool seen from above.",
    statement: String.raw`Bob spends an afternoon trying simple experiments with light. Answer each part by choosing one of the numbered options. Exactly one option is correct in each part. Give its number.

## (a)

A thin converging lens forms a sharp, upside down image of a candle flame on a screen. Bob covers the top half of the lens with a piece of card. The candle, lens and screen stay where they are. What does he see on the screen?

(1) The top half of the image disappears.

(2) The whole image is still there, but it is dimmer.

(3) The bottom half of the image disappears.

(4) The image becomes blurred, because only half of the lens is left to bring the light to a focus.

## (b)

A thin glass lens has a focal length of $$10\ \mathrm{cm}$$ in air. The glass has refractive index $$1.5$$. Bob holds the lens under water, which has refractive index $$1.33$$. What is its focal length now?

(1) Still $$10\ \mathrm{cm}$$, because the focal length is set by the shape of the lens and the glass it is made of.

(2) Shorter than $$10\ \mathrm{cm}$$.

(3) The lens now spreads light out, so it acts as a diverging lens.

(4) Longer than $$10\ \mathrm{cm}$$, and the lens still converges.

## (c)

Bob stands $$3.0\ \mathrm m$$ in front of a large flat mirror on a wall and walks straight towards it at $$0.60\ \mathrm{m/s}$$. At what speed does his image approach him?

(1) $$1.2\ \mathrm{m/s}$$

(2) $$0.60\ \mathrm{m/s}$$, the same speed as his own walking

(3) $$0.30\ \mathrm{m/s}$$, half his walking speed

(4) Zero, because an image in a flat mirror always stays the same size and does not move

## (d)

A swimming pool is $$2.0\ \mathrm m$$ deep and full of still water of refractive index $$4/3$$. Bob looks straight down at a coin on the bottom. How deep does the coin seem to be?

(1) About $$2.7\ \mathrm m$$, deeper than it really is

(2) $$2.0\ \mathrm m$$, because light that leaves the water straight up is not bent

(3) $$1.5\ \mathrm m$$

(4) About $$1.0\ \mathrm m$$, half the real depth`,
    solution: String.raw`## (a)

Every point of the flame sends light to the whole lens. The rays that pass through the lower half of the lens still meet at the same image point as before, so every point of the image is still formed. Only half as much light reaches each image point.

$$\boxed{2}$$

Options (1) and (3) treat each half of the lens as if it made its own half of the image. It does not, so no part of the image goes missing, whichever half is covered. Option (4) is wrong because the rays that are left still meet at the same point on the screen. A smaller opening does not move the focus, so the image stays sharp.

## (b)

The bending at each surface depends on the ratio of the refractive indices on its two sides. For a thin lens with surfaces of radii $$R_1$$ and $$R_2$$ in a medium of index $$n_m$$,

$$\frac1f=\left(\frac{n}{n_m}-1\right)\left(\frac1{R_1}-\frac1{R_2}\right).$$

The bracket with the radii is the same in air and in water. So

$$\frac{f_{\text{water}}}{f_{\text{air}}}=\frac{1.5-1}{1.5/1.33-1}=\frac{0.5}{0.128}=3.9,\qquad f_{\text{water}}\approx39\ \mathrm{cm}.$$

$$\boxed{4}$$

Option (1) forgets that the surroundings matter as well as the glass. Option (2) has the effect the wrong way round: the glass and the water are closer in index, so the light bends less, not more. Option (3) would need the lens to have a lower index than the water around it, and $$1.5$$ is still above $$1.33$$.

## (c)

The image is as far behind the mirror as Bob is in front of it. If Bob is a distance $$x$$ from the mirror, the image is $$2x$$ from him. Bob’s distance falls at $$0.60\ \mathrm{m/s}$$, so

$$\frac{d(2x)}{dt}=2\frac{dx}{dt}=2(0.60\ \mathrm{m/s})=1.2\ \mathrm{m/s}.$$

$$\boxed{1}$$

Option (2) is the speed of the image relative to the mirror, not relative to Bob. Option (3) halves where it should double. Option (4) mixes up the size of the image, which does stay the same, with its position, which does not.

## (d)

Look at a ray that leaves the coin at a small angle $$\theta$$ to the vertical. It meets the surface a sideways distance $$d\tan\theta$$ from the point above the coin, with $$d=2.0\ \mathrm m$$. In air it travels at a larger angle $$\phi$$, with $$\sin\phi=n\sin\theta$$. Traced back, it seems to come from a depth $$d'$$ with $$d'\tan\phi=d\tan\theta$$. For small angles

$$d'=\frac{d\tan\theta}{\tan\phi}\approx\frac{d\theta}{n\theta}=\frac dn=\frac{2.0\ \mathrm m}{4/3}=1.5\ \mathrm m.$$

$$\boxed{3}$$

Option (1) multiplies by $$n$$ where it should divide, and so makes the pool look deeper. Option (2) is right that the one ray going straight up is not bent, but a single ray does not show depth. The eye judges depth from a narrow bundle of rays, and the rays at small angles are bent away from the vertical. Option (4) halves the depth, which would need a refractive index of $$2$$, well above the $$4/3$$ of water.`,
    hints: {
      a: [
        String.raw`Think about which parts of the lens the light from a single point of the flame passes through.`,
        String.raw`Light from one point of the flame spreads over the whole lens, and the lens brings all of it to one point of the image.`,
        String.raw`Covering half the lens removes half the rays to every image point. Ask what that does to the brightness and to the position of each point.`,
      ],
      b: [
        String.raw`A lens bends light because the light changes speed at each surface. What sets how much it changes speed?`,
        String.raw`In the thin lens formula the refractive index appears as the ratio of the glass index to the index of the medium around it.`,
        String.raw`Compare $$n/n_m-1$$ in air, $$0.5$$, with its value in water, $$1.5/1.33-1$$. The focal length goes as one over this number.`,
      ],
      c: [
        String.raw`Where is the image of an object in a flat mirror, compared with the object itself?`,
        String.raw`If Bob is a distance $$x$$ from the mirror, his image is $$x$$ behind it. Write the distance from Bob to his image in terms of $$x$$.`,
        String.raw`That distance is $$2x$$. Take its rate of change, knowing that $$x$$ falls at $$0.60\ \mathrm{m/s}$$.`,
      ],
      d: [
        String.raw`Light from the coin bends as it leaves the water. Does it bend towards the vertical or away from it?`,
        String.raw`Follow a ray at a small angle to the vertical, use Snell’s law at the surface and trace the ray in air back down until it meets the vertical line through the coin.`,
        String.raw`For small angles the apparent depth is the real depth divided by the refractive index of the water.`,
      ],
    },
  },
  {
    id: "arena-light-through-a-lens-twice", title: "Light Through a Lens Twice", topic: "Optics", tags: ["Image formation", "Geometric optics", "Reflection"], importedOn, original: true,
    summary: "Light goes through a lens, bounces off a flat mirror and comes back through the lens. Find the final image.",
    statement: String.raw`A thin converging lens of focal length $$f=20\ \mathrm{cm}$$ stands upright on an optical bench. A small upright object is $$30\ \mathrm{cm}$$ in front of the lens, on its axis. A large flat mirror faces the lens, at right angles to the axis, $$50\ \mathrm{cm}$$ behind the lens. Light from the object passes through the lens, reflects off the mirror and passes back through the lens. Ignore any light reflected by the lens surfaces and use the thin lens equation with small angles.

## (a)

Find the distance from the lens to the final image formed after the light has come back through the lens, in centimetres.

## (b)

Find the height of the final image divided by the height of the object. Make it positive if the final image is upright and negative if it is upside down.

## (c)

Bob moves the mirror so that the final image lands exactly on the object. Find the distance from the lens to the mirror now, for a general object distance $$u$$ in front of the lens with $$u>f$$. Give it in terms of $$u$$ and $$f$$.`,
    solution: String.raw`## (a)

Use $$\frac1u+\frac1v=\frac1f$$ with real distances positive. The first pass through the lens has $$u_1=30\ \mathrm{cm}$$:

$$\frac1{v_1}=\frac1{20}-\frac1{30}=\frac1{60},\qquad v_1=60\ \mathrm{cm}.$$

This image would form $$60\ \mathrm{cm}$$ behind the lens, but the mirror is in the way at $$50\ \mathrm{cm}$$. The light converging towards a point $$10\ \mathrm{cm}$$ behind the mirror is reflected and meets instead at the mirror image of that point, $$10\ \mathrm{cm}$$ in front of the mirror. That is $$40\ \mathrm{cm}$$ from the lens, on the mirror side.

The light then spreads out from this point and reaches the lens again. For the second pass it is a real object at $$u_3=40\ \mathrm{cm}$$:

$$\frac1{v_3}=\frac1{20}-\frac1{40}=\frac1{40},\qquad v_3=40\ \mathrm{cm}.$$

The final image is a real image on the same side as the original object, $$10\ \mathrm{cm}$$ beyond it.

$$\boxed{40\ \mathrm{cm}}$$

## (b)

Multiply the magnifications of the three steps. The first pass gives $$-v_1/u_1=-2$$, the flat mirror gives $$+1$$ and the second pass gives $$-v_3/u_3=-1$$:

$$m=(-2)(+1)(-1)=+2.$$

$$\boxed{2}$$

The image is upright and twice the size of the object. Each pass through the lens turns the image upside down, and there are two of them.

## (c)

The light retraces its path if, after the mirror, it is heading for the very point it came from on the first pass. That happens when the first image falls on the mirror itself, because a point on the mirror is its own mirror image. On the way back the lens then images that point onto the object, by the reversibility of light. So the mirror must be at the first image distance:

$$\frac1d=\frac1f-\frac1u.$$

$$\boxed{d=\frac{uf}{u-f}}$$

With $$u=30\ \mathrm{cm}$$ and $$f=20\ \mathrm{cm}$$ this is $$60\ \mathrm{cm}$$. Any other mirror position puts the returning point at $$2d-v_1$$ from the lens, which differs from $$v_1$$, so the final image misses the object.`,
    hints: {
      a: [
        String.raw`Take it one step at a time: the lens, then the mirror, then the lens again. Each image is the object for the next step.`,
        String.raw`The first image is at $$60\ \mathrm{cm}$$, which is behind the mirror. The mirror reflects the converging light to the mirror image of that point.`,
        String.raw`The mirror sends the light to a point $$10\ \mathrm{cm}$$ in front of the mirror. Find how far that point is from the lens and use it as a real object for the second pass.`,
      ],
      b: [
        String.raw`The total magnification is the product of the magnifications of the three steps.`,
        String.raw`For a thin lens the magnification is $$-v/u$$. A flat mirror gives $$+1$$ for an object in front of it or behind it.`,
        String.raw`Multiply $$-60/30$$, then $$+1$$, then $$-40/40$$, and keep the sign.`,
      ],
      c: [
        String.raw`Light that retraces its own path comes back to the point it started from. When does a flat mirror send light straight back on itself?`,
        String.raw`A point on the surface of a flat mirror is its own mirror image. So put the mirror where the first image forms.`,
        String.raw`The mirror distance equals the first image distance, which you get from $$1/d=1/f-1/u$$.`,
      ],
    },
  },
  {
    id: "arena-light-and-heavy-strings-joined", title: "Light and Heavy Strings Joined", topic: "Waves", tags: ["Standing waves", "String waves", "Boundary conditions"], importedOn, original: true,
    summary: "A string is light on one half and four times heavier on the other. Find its lowest note and the shape of that mode.",
    statement: String.raw`A string of length $$L$$ is fixed at both ends and held at tension $$T$$. Its left half has mass per unit length $$\mu$$ and its right half has mass per unit length $$4\mu$$. The two halves are joined at the middle with a knot of negligible mass. The string vibrates in a plane with small transverse displacements, and gravity and damping can be ignored.

## (a)

Some standing waves on this string have the knot at rest at all times. Find the lowest frequency of such a standing wave, in terms of $$T$$, $$\mu$$ and $$L$$.

## (b)

Take $$L=1.2\ \mathrm m$$, $$T=50\ \mathrm N$$ and $$\mu=2.0\ \mathrm{g/m}$$. Find the fundamental frequency of the string, the lowest frequency at which it can vibrate in a standing wave, in hertz.

## (c)

In the fundamental mode, find the largest displacement anywhere on the light half divided by the largest displacement anywhere on the heavy half.`,
    solution: String.raw`## (a)

The wave speeds are

$$v_1=\sqrt{\frac T\mu}\ \text{on the light half},\qquad v_2=\sqrt{\frac{T}{4\mu}}=\frac{v_1}2\ \text{on the heavy half}.$$

If the knot does not move, each half is a string of length $$L/2$$ fixed at both ends, and each must fit a whole number of half wavelengths. The light half allows $$f=n_1v_1/L$$ and the heavy half allows $$f=n_2v_2/L=n_2v_1/(2L)$$. Both are needed at once, so $$n_2=2n_1$$. The lowest is $$n_1=1$$, $$n_2=2$$.

$$\boxed{f=\frac1L\sqrt{\frac T\mu}}$$

## (b)

In the fundamental the knot moves. Measure $$x$$ from the left end. Take wavenumbers $$k_1=\omega/v_1$$ and $$k_2=\omega/v_2=2k_1$$. Displacements that vanish at the fixed ends are

$$y_1=A\sin(k_1x),\qquad y_2=B\sin\big(k_2(L-x)\big).$$

At the knot the string is continuous, and since the knot has no mass the net force on it is zero. Equal tension on both sides then means equal slopes:

$$A\sin\theta=B\sin2\theta,\qquad Ak_1\cos\theta=-Bk_2\cos2\theta,\qquad\text{with }\theta=\frac{k_1L}2.$$

Divide the second by the first and use $$k_2=2k_1$$:

$$\cot\theta=-2\cot2\theta=-\frac{\cot^2\theta-1}{\cot\theta},\qquad\cot^2\theta=\frac12.$$

The smallest positive root is $$\tan\theta=\sqrt2$$, so $$\theta=0.9553$$. Then

$$f=\frac{k_1v_1}{2\pi}=\frac{\theta v_1}{\pi L}=\frac{\arctan\sqrt2}{\pi L}\sqrt{\frac T\mu}.$$

With $$v_1=\sqrt{50/0.0020}\ \mathrm{m/s}=158\ \mathrm{m/s}$$,

$$f=\frac{(0.9553)(158.1)}{\pi(1.2)}\ \mathrm{Hz}=40\ \mathrm{Hz}.$$

$$\boxed{f=40\ \mathrm{Hz}}$$

This sits between $$v_2/(2L)=33\ \mathrm{Hz}$$, the fundamental of a string that is heavy all along, and $$v_1/(2L)=66\ \mathrm{Hz}$$, that of a light string. It is well below the $$132\ \mathrm{Hz}$$ of part (a).

## (c)

On the light half, $$k_1x$$ runs from $$0$$ to $$\theta=0.955$$, which is less than $$\pi/2$$. So the largest displacement there is at the knot, $$|A|\sin\theta$$.

On the heavy half, $$k_2(L-x)$$ runs from $$0$$ to $$2\theta=1.91$$, which passes $$\pi/2$$. So the heavy half holds the antinode, where the displacement is $$|B|$$.

From $$\tan\theta=\sqrt2$$ we get $$\sin\theta=\sqrt{2/3}$$ and $$\cos\theta=1/\sqrt3$$. The first matching condition gives $$|B|=|A|\sin\theta/\sin2\theta$$, so

$$\frac{|A|\sin\theta}{|B|}=\sin2\theta=2\sin\theta\cos\theta=2\sqrt{\frac23}\,\frac1{\sqrt3}=\frac{2\sqrt2}3.$$

$$\boxed{\frac{2\sqrt2}{3}\approx0.94}$$

The heavy half swings slightly more than the light half, with its antinode at a distance $$\pi/(2k_2)=0.41L$$ from the right end.`,
    hints: {
      a: [
        String.raw`If the knot never moves, each half behaves like a separate string of length $$L/2$$ fixed at both ends.`,
        String.raw`The wave speed on the heavy half is half that on the light half. Write the allowed frequencies of each half.`,
        String.raw`You need $$n_1v_1/L=n_2v_2/L$$ with whole numbers $$n_1$$ and $$n_2$$. Take the smallest pair that works.`,
      ],
      b: [
        String.raw`In the fundamental the knot is not at rest. Write a separate sine wave on each half that is zero at its own fixed end.`,
        String.raw`At the knot the two waves must have the same displacement and the same slope, because the massless knot can carry no net force.`,
        String.raw`With $$\theta=k_1L/2$$ and $$k_2=2k_1$$ the conditions give $$\cot\theta=-2\cot2\theta$$. Solve for $$\tan\theta$$, then use $$f=\theta v_1/(\pi L)$$.`,
      ],
      c: [
        String.raw`Check whether each half contains an antinode, a point where its sine reaches $$\pm1$$, or whether its largest displacement is at the knot.`,
        String.raw`The phase runs up to $$\theta=0.955$$ on the light half and up to $$2\theta=1.91$$ on the heavy half. Compare each with $$\pi/2$$.`,
        String.raw`The light half peaks at the knot, $$A\sin\theta$$, and the heavy half peaks at $$B$$. Use $$A\sin\theta=B\sin2\theta$$ for the ratio.`,
      ],
    },
  },
];
