import type { ArenaSeed } from "../arena-schema";

// Arena set F2, batch 09: five mechanics problems, one of them a set of short conceptual questions with numbered
// options. Original Physcratic problems written on 7 December 2026. They have no source PDF.
const importedOn = "2026-12-07";

export const source09: ArenaSeed[] = [
  {
    id: "arena-crate-on-a-braking-truck", title: "Crate on a Braking Truck", topic: "Mechanics", tags: ["Friction", "Kinematics", "Newton’s laws"], importedOn, original: true,
    summary: "A truck brakes hard and the crate on its bed slides forward. Find how far it slides before it stops on the bed.",
    statement: String.raw`A crate sits on the flat, level bed of a truck, well behind the cab. The coefficient of static friction between the crate and the bed is $$\mu_s$$ and the coefficient of kinetic friction is $$\mu_k$$, with $$\mu_k<\mu_s$$. The truck drives along a straight level road at speed $$v_0$$. Then it brakes with a constant deceleration $$a$$ until it stops, and it stays at rest after that. The free-fall acceleration is $$g$$. The crate does not tip over and never reaches the cab.

## (a)

Find the largest deceleration $$a$$ for which the crate does not slide on the bed. Give it in terms of $$\mu_s$$ and $$g$$.

## (b)

Now the deceleration is larger than that, so the crate slides. Find how far the crate slides along the bed before it comes to rest on the bed. Give the distance in terms of $$v_0$$, $$a$$, $$\mu_k$$ and $$g$$.

## (c)

Take $$v_0=8.0\ \mathrm{m/s}$$, $$a=5.0\ \mathrm{m/s^2}$$, $$\mu_s=0.40$$, $$\mu_k=0.30$$ and $$g=9.8\ \mathrm{m/s^2}$$. Find the distance of part (b).`,
    solution: String.raw`## (a)

If the crate does not slide, it has the same deceleration $$a$$ as the truck. The only horizontal force on it is static friction from the bed, so friction has to supply $$ma$$. Static friction can be at most $$\mu_smg$$:

$$ma\le\mu_smg.$$

$$\boxed{a_{\max}=\mu_sg.}$$

## (b)

Work in the frame of the road. While the crate slides forward over the bed, kinetic friction pushes it backwards with force $$\mu_kmg$$, so the crate slows at the steady rate $$\mu_kg$$. That rate is smaller than $$a$$, so the truck slows faster and the crate moves forward relative to the bed.

The truck stops first. The crate is still moving then, and it keeps sliding forward on the stopped bed at the same rate $$\mu_kg$$ until it stops. So the crate slows at $$\mu_kg$$ the whole time, from $$v_0$$ to rest. In the road frame the two stopping distances are

$$s_{\text{crate}}=\frac{v_0^2}{2\mu_kg},\qquad s_{\text{truck}}=\frac{v_0^2}{2a}.$$

The crate ends that much farther forward than it started on the bed:

$$\boxed{d=\frac{v_0^2}{2}\left(\frac{1}{\mu_kg}-\frac{1}{a}\right).}$$

## (c)

First check that the crate slides: $$\mu_sg=3.9\ \mathrm{m/s^2}$$, which is less than $$5.0\ \mathrm{m/s^2}$$. Then

$$d=\frac{(8.0)^2}{2}\left(\frac{1}{0.30\times9.8}-\frac{1}{5.0}\right)\ \mathrm m=32\times(0.340-0.200)\ \mathrm m=4.5\ \mathrm m.$$

$$\boxed{d\approx4.5\ \mathrm m.}$$`,
    hints: {
      a: [
        String.raw`If the crate stays put on the bed, it slows down exactly as the truck does. Which force makes it slow down?`,
        String.raw`Static friction from the bed is the only horizontal force on the crate. It has to supply $$ma$$, and it can supply at most $$\mu_smg$$.`,
        String.raw`Set $$ma=\mu_smg$$ for the limiting case and solve for $$a$$. The mass cancels.`,
      ],
      b: [
        String.raw`Use the road frame. Once the crate slides, kinetic friction slows it at a steady rate. Does that rate change when the truck stops?`,
        String.raw`The crate slows at $$\mu_kg$$ from $$v_0$$ all the way to rest, on the moving bed and then on the stopped bed. The truck slows at $$a$$.`,
        String.raw`Find each stopping distance with $$v_0^2/(2\times\text{deceleration})$$. The slide along the bed is the crate’s distance minus the truck’s distance.`,
      ],
      c: [
        String.raw`Check first that $$5.0\ \mathrm{m/s^2}$$ is more than $$\mu_sg$$, so the crate really does slide.`,
        String.raw`Put the numbers into your result from part (b). The friction deceleration is $$\mu_kg=2.94\ \mathrm{m/s^2}$$.`,
        String.raw`The crate needs about $$10.9\ \mathrm m$$ to stop on the road and the truck needs $$6.4\ \mathrm m$$. Take the difference.`,
      ],
    },
  },
  {
    id: "arena-jeff-on-a-swing", title: "Jeff on a Swing", topic: "Mechanics", tags: ["Circular motion", "Newton’s laws", "Kinematics"], importedOn, original: true,
    summary: "Four quick questions on the forces and the acceleration of a child on a swing. Pick one numbered option in each.",
    statement: String.raw`Jeff sits on a playground swing and swings back and forth without pushing. Treat Jeff and the seat as one small body on the end of light ropes of fixed length, and ignore air resistance. At each end of the arc the ropes make an angle of $$30^\circ$$ with the vertical. Bob stands still on the ground next to the swing and watches.

Each part has numbered options. Exactly one option is correct. Give its number.

## (a)

At the lowest point of the arc, which way does Jeff’s acceleration point?

(1) It is zero, because his speed is greatest there.

(2) Straight up, towards the top of the ropes.

(3) Straight down, in the direction of his weight.

(4) Horizontal, in the direction he is moving.

## (b)

At one end of the arc Jeff is at rest for an instant. Which way does his acceleration point at that instant?

(1) It is zero, because he is at rest.

(2) Straight down, the way a dropped ball would go.

(3) Along the ropes, towards the top of the ropes.

(4) Along the arc, towards the lowest point.

## (c)

At the lowest point of the arc, how does the pull of the ropes on Jeff compare with his weight?

(1) The pull is larger than his weight.

(2) The pull is equal to his weight.

(3) The pull is smaller than his weight.

(4) It depends on whether he is swinging forwards or backwards.

## (d)

At one end of the arc, at the instant Jeff is at rest, a ball slips out of his hand. What path does Bob see the ball follow until it lands?

(1) A straight line along the tangent to the arc.

(2) A curve that carries on round the arc for a while.

(3) A straight line, vertically down.

(4) A curve that moves forward the way the swing was going.`,
    solution: String.raw`## (a)

At the lowest point Jeff moves on a circle about the top of the ropes. The only forces are his weight, straight down, and the pull of the ropes, straight up. Neither has a part along his motion, so his speed is not changing there. But his direction is changing, so he has the centripetal acceleration $$v^2/L$$, which points towards the centre of the circle, straight up.

Option 1 mixes up speed and acceleration. A greatest speed means the speed has stopped growing, not that the velocity has stopped changing. Option 3 looks at the weight alone and forgets the ropes. Option 4 confuses the direction of the velocity with the direction of the acceleration.

$$\boxed{2}$$

## (b)

At the end of the arc the speed is zero, so the centripetal part $$v^2/L$$ is zero too. The ropes pull just enough to cancel the part of the weight along them, $$mg\cos30^\circ$$. What is left is the part of the weight along the arc, so

$$a=g\sin30^\circ=\frac g2,$$

pointing along the arc towards the lowest point.

Option 1 fails because his velocity is about to change from zero to something, so he is accelerating. Option 2 would need the ropes to go slack, but they still pull with $$mg\cos30^\circ$$. Option 3 is the centripetal direction, and the centripetal acceleration is zero when the speed is zero.

$$\boxed{4}$$

## (c)

At the lowest point the net force has to point up and supply the centripetal force:

$$T-mg=\frac{mv^2}{L}>0.$$

Energy conservation from the end of the arc gives $$v^2=2gL(1-\cos30^\circ)$$, so

$$T=mg\left(3-2\cos30^\circ\right)\approx1.3\,mg.$$

Option 2 would be true only with Jeff at rest. Option 3 has the centripetal force pointing the wrong way. Option 4 fails because the centripetal force depends on $$v^2$$, which is the same for both directions of swing.

$$\boxed{1}$$

## (d)

When the ball leaves his hand it moves with Jeff’s velocity, which is zero at that instant. After that only gravity acts on it. A body that starts from rest with only gravity acting falls straight down.

Option 1 mixes this up with a ball let go while it moves. Even that ball only starts off along the tangent and then curves down, and here there is no velocity along the tangent at all. Option 2 assumes the ball remembers the circle, but nothing pulls it round once it leaves the hand. Option 4 needs a forward velocity at release, and there is none at the end of the arc.

$$\boxed{3}$$`,
    hints: {
      a: [
        String.raw`At the lowest point Jeff moves on part of a circle. Is his velocity changing, even if his speed is not?`,
        String.raw`List the forces there: weight straight down and the ropes straight up. Neither has a part along his motion.`,
        String.raw`What is left is the centripetal acceleration $$v^2/L$$. It points towards the centre of the circle.`,
      ],
      b: [
        String.raw`Zero velocity does not mean zero acceleration. Think about what his velocity does a moment later.`,
        String.raw`Split the acceleration into a part along the ropes and a part along the arc. The part along the ropes is $$v^2/L$$.`,
        String.raw`With $$v=0$$ only the part along the arc is left. It comes from the part of the weight along the arc, $$mg\sin30^\circ$$.`,
      ],
      c: [
        String.raw`Use your answer to part (a). Which way must the net force on Jeff point at the lowest point?`,
        String.raw`The net upward force is the rope pull minus the weight, and it equals $$mv^2/L$$.`,
        String.raw`Since $$mv^2/L$$ is positive, compare $$T=mg+mv^2/L$$ with $$mg$$. Note that $$v^2$$ is the same either way he swings.`,
      ],
      d: [
        String.raw`What is the ball’s velocity at the instant it slips out of Jeff’s hand?`,
        String.raw`Once it has left his hand, which forces act on the ball? Nothing holds it on the circle any more.`,
        String.raw`A body that starts from rest with only gravity acting on it moves along the direction of gravity.`,
      ],
    },
  },
  {
    id: "arena-buoy-in-still-water", title: "Buoy in Still Water", topic: "Mechanics", tags: ["Oscillations", "Buoyancy", "Hydrostatics"], importedOn, original: true,
    summary: "A cylindrical buoy bobs up and down after a push. Find its period and how far it can be pushed before the motion changes.",
    statement: String.raw`A buoy is a closed cylinder of height $$H$$, cross-sectional area $$A$$ and mass $$m$$. Weights at its base keep it floating upright, with its axis vertical, in still water of density $$\rho$$. Bob pushes the buoy straight down and lets it go, and it bobs up and down. Ignore the drag of the water, the water that moves along with the buoy, and any waves. The buoy stays upright. The free-fall acceleration is $$g$$.

## (a)

Find the period of the bobbing when the oscillations are small. Give it in terms of $$m$$, $$\rho$$, $$A$$ and $$g$$.

## (b)

Take $$m=45\ \mathrm{kg}$$, $$A=0.050\ \mathrm{m^2}$$, $$\rho=1000\ \mathrm{kg/m^3}$$ and $$g=9.8\ \mathrm{m/s^2}$$. Find the period.

## (c)

The buoy of part (b) has height $$H=1.5\ \mathrm m$$. Bob pushes it down a distance $$s$$ below its resting position and releases it from rest. Find the largest $$s$$ for which the motion is simple harmonic all the time.`,
    solution: String.raw`## (a)

At rest the buoy floats with a depth $$d$$ under water, where the buoyant force balances the weight:

$$\rho Adg=mg,\qquad d=\frac m{\rho A}.$$

Let $$y$$ be how far the buoy is below its resting position. The depth under water is then $$d+y$$, and the net upward force is

$$\rho A(d+y)g-mg=\rho Agy.$$

This is a restoring force proportional to $$y$$, like a spring of stiffness $$k=\rho Ag$$. So the motion is simple harmonic with period

$$\boxed{T=2\pi\sqrt{\frac{m}{\rho Ag}}.}$$

The same result reads $$T=2\pi\sqrt{d/g}$$, which is the period of a simple pendulum of length $$d$$.

## (b)

The resting depth is $$d=45/(1000\times0.050)\ \mathrm m=0.90\ \mathrm m$$, so

$$T=2\pi\sqrt{\frac{0.90}{9.8}}\ \mathrm s=1.9\ \mathrm s.$$

$$\boxed{T\approx1.9\ \mathrm s.}$$

## (c)

The restoring force stays $$\rho Agy$$ only while the waterline is somewhere on the side of the buoy. Released from rest at $$y=s$$, simple harmonic motion takes the buoy from $$s$$ below its resting position to $$s$$ above it.

At the bottom of the motion the depth under water is $$d+s$$, and this must not be more than $$H$$, or the top goes under. At the top of the motion the depth is $$d-s$$, and this must not be less than zero, or the base comes out. So

$$s\le H-d=0.60\ \mathrm m,\qquad s\le d=0.90\ \mathrm m.$$

The first limit is the tighter one.

$$\boxed{s=0.60\ \mathrm m.}$$`,
    hints: {
      a: [
        String.raw`First find how deep the buoy floats at rest. The buoyant force there equals the weight.`,
        String.raw`Push the buoy down a further distance $$y$$. The extra volume under water is $$Ay$$, so the extra buoyant force is $$\rho Agy$$.`,
        String.raw`A restoring force $$ky$$ on a mass $$m$$ gives a period $$2\pi\sqrt{m/k}$$. Here $$k=\rho Ag$$.`,
      ],
      b: [
        String.raw`Put the numbers into your result from part (a), or first find the resting depth $$m/(\rho A)$$.`,
        String.raw`The resting depth is $$0.90\ \mathrm m$$, and the period is the same as for a pendulum of that length.`,
        String.raw`Work out $$2\pi\sqrt{0.90/9.8}$$ in seconds and round to two significant figures.`,
      ],
      c: [
        String.raw`The restoring force $$\rho Agy$$ holds only while the waterline is on the side of the buoy. What could change that?`,
        String.raw`Released from rest at $$s$$ below its resting position, the buoy swings to $$s$$ above it. Check the top going under and the base coming out.`,
        String.raw`The resting depth is $$0.90\ \mathrm m$$ and the buoy is $$1.5\ \mathrm m$$ tall. Compare $$H-d$$ with $$d$$ and take the smaller.`,
      ],
    },
  },
  {
    id: "arena-water-jet-on-a-cart", title: "Water Jet on a Cart", topic: "Mechanics", tags: ["Momentum transfer", "Fluid flow", "Newton’s laws"], importedOn, original: true,
    summary: "A water jet pushes a cart along a track by hitting a plate on it. Find the force, the best speed for power and the speed it approaches.",
    statement: String.raw`A fixed nozzle sends a horizontal jet of water, of cross-sectional area $$A$$ and speed $$u$$, straight at a flat vertical plate. The plate is fixed to a cart that rolls along a straight level track in the direction of the jet. When the water hits the plate it spreads out sideways over it and leaves the plate with no velocity along the jet, relative to the plate. Water has density $$\rho$$. The jet keeps its speed and its cross-section all the way to the plate. Ignore the fall of the jet under gravity.

## (a)

The cart moves away from the nozzle at speed $$v$$, with $$0\le v<u$$. Find the force of the water on the plate in terms of $$\rho$$, $$A$$, $$u$$ and $$v$$.

## (b)

Find the cart speed $$v$$ at which the water delivers power to the cart at the greatest rate. Give it in terms of $$u$$.

## (c)

Take $$A=2.0\ \mathrm{cm^2}$$, $$u=12\ \mathrm{m/s}$$ and $$\rho=1000\ \mathrm{kg/m^3}$$. Rolling resistance on the cart is a constant force of $$4.5\ \mathrm N$$ against its motion. The cart starts from rest and speeds up. Find the speed it approaches.`,
    solution: String.raw`## (a)

Work in the frame of the cart, which moves at a steady speed $$v$$. In that frame the jet comes in at speed $$u-v$$, so water reaches the plate at the mass rate

$$\frac{dm}{dt}=\rho A(u-v).$$

Each kilogram arrives with velocity $$u-v$$ along the jet and leaves with none, so it loses momentum $$u-v$$. The force is the rate of loss of momentum:

$$\boxed{F=\rho A(u-v)^2.}$$

A common slip is to use the mass rate $$\rho Au$$ that leaves the nozzle. Water leaves the nozzle at that rate, but while the cart moves away the jet between them gets longer, so less water reaches the plate.

## (b)

The power delivered to the cart is

$$P=Fv=\rho A(u-v)^2v.$$

Setting $$dP/dv=0$$ gives

$$\rho A(u-v)(u-3v)=0.$$

The root $$v=u$$ gives zero power, so the greatest power is at

$$\boxed{v=\frac u3.}$$

## (c)

At the speed the cart approaches, the water force equals the rolling resistance $$f$$:

$$\rho A(u-v)^2=f,\qquad u-v=\sqrt{\frac f{\rho A}}=\sqrt{\frac{4.5}{1000\times2.0\times10^{-4}}}\ \mathrm{m/s}=4.7\ \mathrm{m/s}.$$

At rest the water force is $$\rho Au^2=29\ \mathrm N$$, more than $$4.5\ \mathrm N$$, so the cart does start and speeds up towards this speed.

$$\boxed{v=12-4.7\approx7.3\ \mathrm{m/s}.}$$`,
    hints: {
      a: [
        String.raw`Force is the rate at which the plate takes momentum from the water. Look at it from the cart, where the plate is at rest.`,
        String.raw`In the cart’s frame the jet arrives at speed $$u-v$$. How much mass reaches the plate each second at that speed?`,
        String.raw`Mass rate $$\rho A(u-v)$$ times the momentum lost per kilogram, $$u-v$$, gives the force.`,
      ],
      b: [
        String.raw`The power the water gives the cart is the force on the plate times the cart’s speed.`,
        String.raw`Write $$P=\rho A(u-v)^2v$$ and find where its derivative with respect to $$v$$ is zero.`,
        String.raw`The derivative is $$\rho A(u-v)(u-3v)$$. One root gives zero power, so take the other.`,
      ],
      c: [
        String.raw`At a steady speed the net force on the cart is zero. Which two forces balance?`,
        String.raw`Set $$\rho A(u-v)^2$$ equal to $$4.5\ \mathrm N$$. Remember that $$2.0\ \mathrm{cm^2}=2.0\times10^{-4}\ \mathrm{m^2}$$.`,
        String.raw`You should find $$u-v=\sqrt{22.5}\ \mathrm{m/s}$$. Subtract that from $$12\ \mathrm{m/s}$$.`,
      ],
    },
  },
  {
    id: "arena-box-pulled-towards-a-pulley", title: "Box Pulled Towards a Pulley", topic: "Mechanics", tags: ["Friction", "Energy conservation", "Newton’s laws"], importedOn, original: true,
    summary: "A rope over a high pulley drags a box across a rough floor. The friction changes as the rope steepens. Find the final speed.",
    statement: String.raw`A small box of mass $$m$$ rests on a rough horizontal floor. The coefficient of friction between the box and the floor is $$\mu$$, for both static and sliding friction. A light rope is tied to the box. It runs up to a small smooth pulley fixed a height $$h$$ above the floor, then down to Jeff, who pulls it with a constant tension $$T$$. Treat the box as a point on the floor. At the start the box is at rest a horizontal distance $$x_0$$ from the point on the floor directly below the pulley. Take $$T<mg$$, so the box never lifts off the floor, and assume the box slides all the way to the point below the pulley. The free-fall acceleration is $$g$$.

## (a)

Find the work done by the rope on the box as the box moves to the point below the pulley. Give it in terms of $$T$$, $$x_0$$ and $$h$$.

## (b)

Find the work done against friction over the same trip. Give it in terms of $$\mu$$, $$m$$, $$g$$, $$T$$, $$x_0$$ and $$h$$, and write it using the natural logarithm ln.

## (c)

Take $$m=4.0\ \mathrm{kg}$$, $$\mu=0.50$$, $$h=1.2\ \mathrm m$$, $$x_0=3.0\ \mathrm m$$, $$T=30\ \mathrm N$$ and $$g=9.8\ \mathrm{m/s^2}$$. Find the speed of the box when it reaches the point below the pulley.`,
    solution: String.raw`## (a)

The rope pulls the box with force $$T$$ along the rope, towards the pulley. The rope is light and the pulley is smooth, so the work the rope does on the box equals $$T$$ times the length of rope that passes over the pulley. That length is how much shorter the straight piece from the pulley to the box becomes:

$$\sqrt{x_0^2+h^2}-h.$$

$$\boxed{W_{\text{rope}}=T\left(\sqrt{x_0^2+h^2}-h\right).}$$

You get the same result by adding up the horizontal pull, $$\int_0^{x_0}\frac{Tx}{\sqrt{x^2+h^2}}\,dx$$.

## (b)

When the box is a distance $$x$$ from the point below the pulley, the rope pulls up on it with $$T\sin\phi=Th/\sqrt{x^2+h^2}$$. So the floor pushes up with

$$N=mg-\frac{Th}{\sqrt{x^2+h^2}},$$

which is positive because $$T<mg$$. Sliding friction is $$\mu N$$, and it gets smaller as the rope gets steeper. The work against it is

$$W_f=\mu\int_0^{x_0}\left(mg-\frac{Th}{\sqrt{x^2+h^2}}\right)dx.$$

With $$\int\frac{dx}{\sqrt{x^2+h^2}}=\ln\left(x+\sqrt{x^2+h^2}\right)$$,

$$\boxed{W_f=\mu\left(mgx_0-Th\ln\frac{x_0+\sqrt{x_0^2+h^2}}{h}\right).}$$

## (c)

First check that the box starts. At $$x_0=3.0\ \mathrm m$$ the rope is at $$\tan\phi=0.40$$ to the floor. The horizontal pull is $$27.9\ \mathrm N$$ and the most static friction can give is $$0.50\times(39.2-11.1)\ \mathrm N=14.0\ \mathrm N$$, so the box moves. With $$\sqrt{x_0^2+h^2}=3.23\ \mathrm m$$,

$$W_{\text{rope}}=30\times(3.23-1.2)\ \mathrm J=60.9\ \mathrm J,$$

$$W_f=0.50\left(39.2\times3.0-30\times1.2\times\ln\frac{3.0+3.23}{1.2}\right)\ \mathrm J=0.50\times(117.6-59.3)\ \mathrm J=29.1\ \mathrm J.$$

The kinetic energy at the end is $$60.9-29.1=31.8\ \mathrm J$$, so

$$v=\sqrt{\frac{2\times31.8}{4.0}}\ \mathrm{m/s}.$$

$$\boxed{v\approx4.0\ \mathrm{m/s}.}$$

Near the end the box slows down, because the horizontal pull goes to zero while friction does not. Its kinetic energy is least at the end, and that is still positive, so it does get there.`,
    hints: {
      a: [
        String.raw`The tension is the same all along the rope. Think about how much rope Jeff pulls in, not about the changing angle.`,
        String.raw`The work done by the rope on the box is $$T$$ times the length of rope that passes over the pulley.`,
        String.raw`That length is the starting length of the slanted piece, $$\sqrt{x_0^2+h^2}$$, minus the final length $$h$$.`,
      ],
      b: [
        String.raw`The rope lifts a little on the box, so the floor pushes up with less than $$mg$$. How does this change along the way?`,
        String.raw`At distance $$x$$ the normal force is $$mg-Th/\sqrt{x^2+h^2}$$. Friction is $$\mu$$ times that, so integrate it from $$0$$ to $$x_0$$.`,
        String.raw`Use $$\int dx/\sqrt{x^2+h^2}=\ln(x+\sqrt{x^2+h^2})$$. Write ln for the natural logarithm in your answer.`,
      ],
      c: [
        String.raw`Use the work energy theorem. The kinetic energy at the end is the rope’s work minus the work against friction.`,
        String.raw`With the numbers, $$\sqrt{x_0^2+h^2}=3.23\ \mathrm m$$, so the rope does about $$61\ \mathrm J$$ of work.`,
        String.raw`Friction takes about $$29\ \mathrm J$$. Set $$\tfrac12mv^2$$ equal to what is left and solve for $$v$$.`,
      ],
    },
  },
];
