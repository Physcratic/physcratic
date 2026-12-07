import type { ArenaSeed } from "../arena-schema";

// Arena set F2, batch 11, thermodynamics and waves. Original Physcratic problems written on 8 December 2026.
// They have no source PDF and no figures.
const importedOn = "2026-12-08";

export const source11: ArenaSeed[] = [
  {
    id: "arena-cork-in-a-warm-bottle", title: "Cork in a Warm Bottle", topic: "Thermodynamics", tags: ["Ideal gas", "Pressure"], importedOn, original: true,
    summary: "A corked bottle of air is warmed until the cork pops. Find the temperature and how much air escapes.",
    statement: String.raw`Bob pushes a cork into the neck of a glass bottle of air and stands the bottle in a pan of water, which he then heats slowly. The cork has cross-sectional area $$A$$. Friction between the cork and the neck can hold the cork in place against a push of up to $$F$$, and no more. At the start the air in the bottle is at the outside pressure $$p_0$$ and at temperature $$T_1$$. Treat the air as an ideal gas. The volume of the bottle does not change, no air leaks past the cork before it moves, and the outside pressure stays $$p_0$$. Ignore the weight of the cork.

## (a)

Find the temperature of the air in the bottle at the moment the cork starts to move. Give it in terms of $$T_1$$, $$F$$, $$p_0$$ and $$A$$.

## (b)

Take $$T_1=290\ \mathrm K$$, $$p_0=1.0\times10^5\ \mathrm{Pa}$$, $$A=2.0\ \mathrm{cm^2}$$ and $$F=4.0\ \mathrm N$$. Find that temperature in kelvin.

## (c)

The cork flies out. Later the air left in the bottle is at pressure $$p_0$$ and back at the temperature of part (b). What fraction of the air molecules that were in the bottle just before the cork moved has left it? Give a number.`,
    solution: String.raw`## (a)

Look at the forces on the cork along the neck. The air inside pushes out with $$pA$$, the outside air pushes in with $$p_0A$$, and friction holds the cork back with up to $$F$$. The cork starts to move when

$$(p-p_0)A=F,\qquad p=p_0+\frac FA.$$

The amount of air and the volume are fixed, so the ideal gas law gives $$p/T=p_0/T_1$$. Then

$$\boxed{T=T_1\left(1+\frac{F}{p_0A}\right).}$$

## (b)

First convert the area, $$A=2.0\times10^{-4}\ \mathrm{m^2}$$. Then $$p_0A=20\ \mathrm N$$ and $$F/(p_0A)=0.20$$, so

$$T=(290\ \mathrm K)(1.20)=348\ \mathrm K.$$

$$\boxed{T=348\ \mathrm K\approx3.5\times10^2\ \mathrm K}$$

That is about $$75\ ^\circ\mathrm C$$, which hot water from the stove can reach.

## (c)

Just before the cork moves, the pressure is $$1.20\,p_0$$ and the temperature is that of part (b). Later the air left inside is at $$p_0$$, back at that same temperature and in the same volume. The air may cool for a moment as it rushes out, but only the final state matters here. The number of molecules is proportional to $$pV/T$$, so the fraction still inside is

$$\frac{p_0}{1.20\,p_0}=\frac56.$$

The fraction that has left is

$$\boxed{1-\frac56=\frac16\approx0.17.}$$

A common slip is to answer $$0.20$$. That is the drop in pressure measured as a fraction of $$p_0$$, not as a fraction of the pressure just before the cork moved.`,
    hints: {
      a: [
        String.raw`Start with the cork. Which three forces act on it along the neck, and when is friction no longer enough to hold it?`,
        String.raw`The cork moves when the pressure difference times the area equals $$F$$. That fixes the pressure inside at that moment.`,
        String.raw`The bottle is sealed and rigid, so $$p/T$$ stays equal to $$p_0/T_1$$. Solve for $$T$$ with $$p=p_0+F/A$$.`,
      ],
      b: [
        String.raw`Use your result from part (a). Watch the units of the area before you put the numbers in.`,
        String.raw`One square centimetre is $$10^{-4}\ \mathrm{m^2}$$, so the outside air pushes on the cork with $$p_0A=20\ \mathrm N$$.`,
        String.raw`The ratio $$F/(p_0A)$$ is a pure number. Multiply $$T_1$$ by one plus that ratio.`,
      ],
      c: [
        String.raw`The number of molecules in the bottle is proportional to $$pV/T$$. Compare the state just before the cork moves with the later state, when the air is back at the temperature of part (b).`,
        String.raw`The volume is the same and the air is back at the same temperature, so only the pressure differs, $$1.20\,p_0$$ before and $$p_0$$ later. So the fraction of molecules still inside is the ratio of those two pressures.`,
        String.raw`Subtract the fraction that stays from 1. Divide by the pressure before the cork moved, not by $$p_0$$.`,
      ],
    },
  },
  {
    id: "arena-pulses-on-a-stretched-cord", title: "Pulses on a Stretched Cord", topic: "Waves", tags: ["String waves", "Wave speed", "Wave reflection"], importedOn, original: true,
    summary: "Four short questions on waves on a cord: tension, shaking faster, a tied end and two pulses that cancel.",
    statement: String.raw`Each part below has numbered options. Answer with the number of the option you choose.

Jeff holds one end of a long, light cord. The other end is tied firmly to a heavy post, and Jeff keeps the cord straight and horizontal under tension. Waves on the cord are small sideways displacements, so the tension does not change while a wave passes. Ignore gravity, air resistance and any loss of energy in the cord.

## (a)

Jeff pulls harder, so that the tension in the cord is twice what it was. The speed of a pulse along the cord

1. stays the same, because the wave speed depends only on the cord.
2. becomes about 1.4 times as large.
3. becomes twice as large.
4. becomes four times as large.

## (b)

The tension is back to its first value. Jeff moves his hand up and down steadily and sends a long train of waves down the cord. Then he moves his hand twice as many times per second. The wavelength on the cord

1. doubles, because Jeff’s hand now moves the cord up and down more often.
2. stays the same, because the waves travel at the same speed.
3. stays the same, because the speed and the frequency both double.
4. halves, because the speed stays the same while the frequency doubles.

## (c)

Jeff sends a single upward pulse towards the post. The pulse that comes back from the post

1. is upside down, because the post pulls the cord down as the pulse arrives.
2. is upright, because a pulse bounces back the same way up as it went out.
3. does not exist, because the post absorbs the pulse.
4. is upright and twice as tall, because the incoming and outgoing pulses add at the post.

## (d)

Two pulses of the same shape and size travel towards each other along the cord. One is an upward bump and the other is a downward dip, and the dip is the bump turned upside down. At one instant they overlap exactly and the cord is perfectly straight. At that instant the energy the two pulses carried

1. is zero, because the two pulses have cancelled out.
2. is all stored in the stretching of the cord.
3. is all kinetic energy of the moving cord.
4. has been half turned into heat, and it returns as the pulses separate.`,
    solution: String.raw`## (a)

The speed of a wave on a cord is

$$v=\sqrt{\frac T\mu},$$

where $$\mu$$ is the mass per unit length. Doubling the tension multiplies the speed by $$\sqrt2\approx1.4$$.

Option 1 is wrong because the tension is part of what sets the speed, not only the cord itself. Option 3 treats the speed as proportional to the tension instead of its square root. Option 4 squares where it should take a square root.

$$\boxed{2}$$

## (b)

The speed is set by the tension and the cord, so it does not change when Jeff shakes faster. With $$v=f\lambda$$ and $$v$$ fixed, doubling $$f$$ halves $$\lambda$$.

Option 1 has the relation the wrong way round. Option 2 starts from the right fact, that the speed is unchanged, but forgets that $$f\lambda$$ has to stay equal to it. Option 3 assumes that shaking faster makes the waves travel faster, which it does not.

$$\boxed{4}$$

## (c)

At the tied end the cord cannot move. While the pulse arrives, the post pulls the cord down, against the upward displacement, and that sends back an inverted pulse. One way to see it is to imagine an inverted pulse coming the other way from beyond the post, so that the two always cancel at the post.

Option 2 describes a free end, such as a light ring that slides on a smooth pole. Option 3 fails because a heavy fixed post takes no energy from the cord, so the whole pulse comes back. Option 4 mixes up the two cases. Doubling at the end happens only at a free end, and only while the pulse is reflecting.

$$\boxed{1}$$

## (d)

Energy cannot vanish, because nothing in the cord removes it. At the instant the cord is straight there is no displacement, so the cord is not bent and holds no extra stretching energy. But it is moving. At each point the velocity the bump gives the cord and the velocity the dip gives it point the same way and add, so the cord sweeps quickly through its straight position. All the energy is kinetic at that instant, and the pulses come out again unchanged.

Option 1 confuses cancelling displacements with cancelling energy. Option 2 has the wrong form of energy, because a straight cord is not stretched beyond its usual length. Option 4 brings in a loss that the problem has ruled out, and heat would not come back out as two pulses anyway.

$$\boxed{3}$$`,
    hints: {
      a: [
        String.raw`The speed of a wave on a cord depends on two things: the tension and how heavy the cord is per metre.`,
        String.raw`Write the wave speed as $$v=\sqrt{T/\mu}$$. The cord, and so $$\mu$$, has not changed.`,
        String.raw`Doubling $$T$$ multiplies $$v$$ by the square root of 2. Pick the option with that factor.`,
      ],
      b: [
        String.raw`Ask first what sets the speed of the waves. Does the way Jeff moves his hand change it?`,
        String.raw`The speed is fixed by the tension and the cord. The frequency is set by Jeff’s hand. They are linked by $$v=f\lambda$$.`,
        String.raw`Keep $$v$$ the same, double $$f$$ and see what has to happen to $$\lambda$$ for the product to stay equal to $$v$$.`,
      ],
      c: [
        String.raw`Think about what the end of the cord at the post is allowed to do while the pulse arrives there.`,
        String.raw`The tied end cannot move. Picture the post pulling down on the cord as the upward pulse tries to lift it.`,
        String.raw`Imagine a second pulse coming from beyond the post so that the cord at the post never moves. Which way up must that pulse be?`,
      ],
      d: [
        String.raw`Energy in this cord cannot disappear. Ask in which forms a wave on a cord can store it.`,
        String.raw`A wave stores energy in the bending and stretching of the cord and in its motion. At the instant the cord is straight, which one is zero?`,
        String.raw`At each point of the overlap the bump’s motion and the dip’s motion point the same way, so their velocities add. The straight cord is moving fast.`,
      ],
    },
  },
  {
    id: "arena-insulating-a-shed-wall", title: "Insulating a Shed Wall", topic: "Thermodynamics", tags: ["Heat conduction", "Heat transfer"], importedOn, original: true,
    summary: "Heat leaks through a wooden wall with foam on the inside. Find the heat flow and the temperature between the layers.",
    statement: String.raw`A wall of Jeff’s shed is a flat sheet of wood of thickness $$d_1$$ and thermal conductivity $$k_1$$. He fixes a layer of foam of thickness $$d_2$$ and thermal conductivity $$k_2$$ flat against the inside of the wood. The inside face of the foam is at temperature $$T_i$$ and the outside face of the wood is at temperature $$T_o$$, with $$T_i>T_o$$. Assume the heat flows straight through the wall, at right angles to its faces, and that the temperatures have stopped changing. Ignore heat flow round the edges of the wall.

## (a)

Find the rate of heat flow through the wall per unit area. Give it in terms of $$T_i$$, $$T_o$$, $$d_1$$, $$d_2$$, $$k_1$$ and $$k_2$$.

## (b)

The wood is $$3.0\ \mathrm{cm}$$ thick with $$k_1=0.12\ \mathrm{W\,m^{-1}\,K^{-1}}$$. The foam is $$3.0\ \mathrm{cm}$$ thick with $$k_2=0.030\ \mathrm{W\,m^{-1}\,K^{-1}}$$. The inside face is at $$18\ ^\circ\mathrm C$$ and the outside face at $$-7.0\ ^\circ\mathrm C$$. Find the temperature where the foam meets the wood, in degrees Celsius.

## (c)

Jeff replaces the foam of part (b) with a thicker layer of the same foam. He wants the heat flow through the wall to be one tenth of what it would be through the bare wood alone, with the same face temperatures. How thick must the foam be, in centimetres?`,
    solution: String.raw`## (a)

Nothing in the wall is warming up or cooling down, so the same heat flow per unit area, $$q$$, passes through the foam and through the wood. For one layer, $$q=k\,\Delta T/d$$, so the temperature drop across it is $$q\,d/k$$. The two drops add up to the whole difference:

$$T_i-T_o=q\left(\frac{d_2}{k_2}+\frac{d_1}{k_1}\right).$$

$$\boxed{q=\frac{T_i-T_o}{\dfrac{d_1}{k_1}+\dfrac{d_2}{k_2}}.}$$

Each layer acts like a resistor in series, with resistance $$d/k$$ for each square metre.

## (b)

The resistances per square metre are

$$\frac{d_1}{k_1}=\frac{0.030}{0.12}=0.25\ \mathrm{m^2\,K\,W^{-1}},\qquad \frac{d_2}{k_2}=\frac{0.030}{0.030}=1.0\ \mathrm{m^2\,K\,W^{-1}}.$$

The temperature difference is $$25\ \mathrm K$$, so $$q=25/1.25=20\ \mathrm{W\,m^{-2}}$$. The foam is on the inside, and the drop across it is $$20\times1.0=20\ \mathrm K$$. So the boundary is at

$$18-20=-2.0\ ^\circ\mathrm C.$$

$$\boxed{-2.0\ ^\circ\mathrm C}$$

Check from the outside: the drop across the wood is $$20\times0.25=5.0\ \mathrm K$$, and $$-7.0+5.0=-2.0$$. Most of the temperature drop is across the foam, because it has most of the resistance. The boundary is below freezing, so damp air that reaches it from the shed would freeze there.

## (c)

Through the bare wood, $$q_0=25/0.25=100\ \mathrm{W\,m^{-2}}$$. One tenth of that needs ten times the total resistance, $$2.5\ \mathrm{m^2\,K\,W^{-1}}$$. The wood still gives $$0.25$$, so the foam must give $$2.25$$:

$$d_2=2.25\times0.030\ \mathrm m=0.0675\ \mathrm m.$$

$$\boxed{d_2\approx6.8\ \mathrm{cm}}$$

The face temperatures drop out of this part. Giving all of the $$2.5\ \mathrm{m^2\,K\,W^{-1}}$$ to the foam, and forgetting the wood, would give $$7.5\ \mathrm{cm}$$.`,
    hints: {
      a: [
        String.raw`In a steady state no layer gains or loses heat. What does that tell you about the heat flow through the foam and through the wood?`,
        String.raw`The same $$q$$ passes through both layers. For each one $$q=k\,\Delta T/d$$, so its temperature drop is $$q\,d/k$$.`,
        String.raw`Add the two drops and set the sum equal to $$T_i-T_o$$. Then solve for $$q$$.`,
      ],
      b: [
        String.raw`Work out $$d/k$$ for each layer in SI units. These behave like two resistances in series.`,
        String.raw`The total is $$1.25\ \mathrm{m^2\,K\,W^{-1}}$$ for a $$25\ \mathrm K$$ difference, which gives $$q$$.`,
        String.raw`Start at the inside face, which touches the foam, and subtract the drop across the foam, $$q\,d_2/k_2$$.`,
      ],
      c: [
        String.raw`Find the heat flow through the bare wood first. What total resistance gives one tenth of it?`,
        String.raw`Ten times less heat flow needs ten times the resistance, so the wall needs $$2.5\ \mathrm{m^2\,K\,W^{-1}}$$ in all.`,
        String.raw`Take away the part the wood already gives, $$0.25$$, then multiply what is left by $$k_2$$ to get the thickness.`,
      ],
    },
  },
  {
    id: "arena-driving-towards-a-cliff", title: "Driving Towards a Cliff", topic: "Waves", tags: ["Doppler effect", "Acoustics", "Sound propagation"], importedOn, original: true,
    summary: "A driver sounds the horn while heading for a cliff face and hears beats with the echo, first in still air and then in wind.",
    statement: String.raw`Jeff drives at a constant speed $$u$$ straight towards a large flat cliff face, along a road at right angles to it. He holds down his horn, which sounds at frequency $$f$$ in the frame of the car. The speed of sound in still air is $$c$$, and $$u<c$$. Jeff hears the horn directly and also its echo from the cliff. Treat the cliff as a perfect fixed reflector.

## (a)

The air is still. Find the frequency of the echo that Jeff hears, in terms of $$f$$, $$c$$ and $$u$$.

## (b)

Take $$u=20\ \mathrm{m\,s^{-1}}$$, $$f=400\ \mathrm{Hz}$$ and $$c=340\ \mathrm{m\,s^{-1}}$$. Jeff hears beats between the horn and its echo. Find the beat frequency in hertz.

## (c)

On another day a steady wind blows at speed $$w$$ from the cliff towards the car, along the road, with $$u+w<c$$. The speed of sound relative to the air is still $$c$$. Find the frequency of the echo that Jeff hears now, in terms of $$f$$, $$c$$, $$u$$ and $$w$$.`,
    solution: String.raw`## (a)

Treat it as two steps. First the cliff is a still listener and the car is a moving source. The car follows its own sound, so the crests heading for the cliff are only $$(c-u)/f$$ apart, and the cliff receives

$$f_1=\frac{fc}{c-u}.$$

Then the cliff sends this frequency back as a still source, and Jeff is a listener moving towards it at $$u$$. He meets crests at the rate $$(c+u)$$ divided by the spacing $$c/f_1$$:

$$\boxed{f_2=f\,\frac{c+u}{c-u}.}$$

## (b)

Jeff moves with his horn, so he hears it directly at $$f$$. The echo is at

$$f_2=400\times\frac{360}{320}=450\ \mathrm{Hz}.$$

The beat frequency is the difference:

$$\boxed{f_2-f=50\ \mathrm{Hz}.}$$

The common shortcut $$2fu/c$$ gives $$47\ \mathrm{Hz}$$. It only holds when $$u$$ is much less than $$c$$, and here $$u/c$$ is about 6 percent.

## (c)

Work in the frame of the ground. Towards the cliff the sound moves against the wind, at $$c-w$$. Back towards the car it moves with the wind, at $$c+w$$.

The car sends crests every $$1/f$$ and moves $$u/f$$ between them, so the crests going out are $$(c-w-u)/f$$ apart. They reach the still cliff at speed $$c-w$$, so

$$f_1=f\,\frac{c-w}{c-w-u}.$$

The reflected crests leave the cliff at this rate and travel at $$c+w$$, so they are $$(c+w)/f_1$$ apart. The car runs into them at the closing speed $$c+w+u$$:

$$\boxed{f_2=f\,\frac{(c-w)(c+w+u)}{(c-w-u)(c+w)}.}$$

With $$w=0$$ this goes back to part (a). For the numbers of part (b) and a wind of $$10\ \mathrm{m\,s^{-1}}$$ it gives $$450.1\ \mathrm{Hz}$$. The wind slows the sound one way and speeds it up the other, and to first order in $$w$$ the two effects cancel.`,
    hints: {
      a: [
        String.raw`Split the echo into two Doppler shifts: one with the cliff as a listener, then one with the cliff as a source.`,
        String.raw`On the way out the car chases its own sound, so the crests are $$(c-u)/f$$ apart. On the way back Jeff runs into the crests at $$c+u$$.`,
        String.raw`The cliff hears $$fc/(c-u)$$. Multiply that by $$(c+u)/c$$ for a listener moving towards a still source.`,
      ],
      b: [
        String.raw`Which frequency does Jeff hear straight from the horn? He and the horn move together.`,
        String.raw`He hears the horn at $$f$$ and the echo at the result of part (a). Beats come at the difference of the two.`,
        String.raw`Work out $$400\times360/320$$ and subtract $$400\ \mathrm{Hz}$$. Do not use the small speed shortcut here.`,
      ],
      c: [
        String.raw`Work in the ground frame. The wind changes how fast the sound moves over the ground, and the change is different each way.`,
        String.raw`Out to the cliff the sound moves at $$c-w$$ and the crests are $$(c-w-u)/f$$ apart. Back to the car it moves at $$c+w$$.`,
        String.raw`The cliff hears $$f(c-w)/(c-w-u)$$. The car meets the returning crests at closing speed $$c+w+u$$, with spacing $$(c+w)/f_1$$.`,
      ],
    },
  },
  {
    id: "arena-pumping-up-a-tyre", title: "Pumping Up a Tyre", topic: "Thermodynamics", tags: ["Ideal gas", "Pressure"], importedOn, original: true,
    summary: "A hand pump with a little dead space inflates a tyre. Find the highest pressure it can reach and the strokes needed.",
    statement: String.raw`Bob inflates a bicycle tyre with a hand pump. The tyre has a fixed volume $$V$$ and starts full of air at the outside pressure $$p_0$$. The pump is a cylinder with a piston. At the start of each stroke the piston is pulled fully out and the pump holds a volume $$v+v_c$$ of air. Bob then pushes the piston fully in, which leaves a small gap of volume $$v_c$$ that the piston cannot empty. The pump has two one-way valves. The inlet valve lets outside air in whenever the pressure in the pump is below $$p_0$$. The outlet valve lets air from the pump into the tyre whenever the pressure in the pump is above the pressure in the tyre. Bob works slowly, so all the air stays at the outside temperature. Treat the air as an ideal gas and ignore the volume of the hose.

## (a)

Suppose first that the pump has no gap, so $$v_c=0$$. Find the pressure in the tyre after $$n$$ full strokes, in terms of $$p_0$$, $$n$$, $$v$$ and $$V$$.

## (b)

Now $$v_c$$ is not zero. However many strokes Bob makes, the pressure in the tyre stays below a certain limit. Find that limit in terms of $$p_0$$, $$v$$ and $$v_c$$.

## (c)

Take $$V=2.0\ \mathrm L$$, $$v=0.20\ \mathrm L$$, $$v_c=0.020\ \mathrm L$$ and $$p_0=1.0\times10^5\ \mathrm{Pa}$$. What is the smallest number of full strokes after which the absolute pressure in the tyre is at least $$4.0\times10^5\ \mathrm{Pa}$$?`,
    solution: String.raw`## (a)

With no gap, every stroke draws in a volume $$v$$ of outside air and pushes all of it into the tyre. At a fixed temperature the amount of air is proportional to $$pV$$, so after $$n$$ strokes

$$pV=p_0V+n\,p_0v.$$

$$\boxed{p=p_0\left(1+\frac{nv}{V}\right).}$$

## (b)

At the start of a stroke the pump holds outside air, $$v+v_c$$ of it at $$p_0$$. Pushed fully in, on its own, that air would reach

$$p^*=p_0\,\frac{v+v_c}{v_c}.$$

The outlet valve opens only if the pump pressure gets above the tyre pressure. Once the tyre reaches $$p^*$$, the pump can never get above it, so nothing more goes in.

To see that the tyre creeps up towards $$p^*$$, follow one stroke with the tyre at $$p_k$$ below $$p^*$$. The outlet valve opens part way in, and at the end of the stroke the gap and the tyre share one pressure $$p_{k+1}$$. Counting the air,

$$p_{k+1}(V+v_c)=p_0(v+v_c)+p_kV.$$

Subtract $$p^*(V+v_c)$$ from both sides and use $$p^*v_c=p_0(v+v_c)$$:

$$p^*-p_{k+1}=\frac{V}{V+v_c}\,(p^*-p_k).$$

On the way back out, the air left in the gap expands, and the inlet opens once it is below $$p_0$$, so each stroke again starts with $$v+v_c$$ at $$p_0$$. The gap to $$p^*$$ shrinks by the same factor every stroke and never reaches zero.

$$\boxed{p_{\max}=p_0\left(1+\frac{v}{v_c}\right).}$$

## (c)

Here $$p^*=11\,p_0=1.1\times10^6\ \mathrm{Pa}$$, and from part (b), starting at $$p_0$$,

$$p^*-p_n=(p^*-p_0)\left(\frac{V}{V+v_c}\right)^n=(10\,p_0)\left(\frac{2.0}{2.02}\right)^n.$$

The tyre reaches $$4.0\,p_0$$ when $$p^*-p_n\le7.0\,p_0$$:

$$\left(\frac{2.0}{2.02}\right)^n\le0.70,\qquad n\ge\frac{\ln0.70}{\ln(2.0/2.02)}=35.9.$$

After 35 strokes the tyre is at $$3.94\times10^5\ \mathrm{Pa}$$, and after 36 at $$4.01\times10^5\ \mathrm{Pa}$$.

$$\boxed{36\ \text{strokes}}$$

The pump with no gap of part (a) would need only 30. The small gap costs 6 strokes here, because every stroke leaves a little compressed air behind and that air then takes up room that fresh air would otherwise fill.`,
    hints: {
      a: [
        String.raw`At a fixed temperature, the amount of air in a container is proportional to its pressure times its volume.`,
        String.raw`Each stroke adds the air from a volume $$v$$ at $$p_0$$ to the tyre, so $$pV$$ grows by $$p_0v$$ every stroke.`,
        String.raw`Write $$pV=p_0V+np_0v$$ and divide by $$V$$.`,
      ],
      b: [
        String.raw`Ask when the outlet valve can open at all. How high can the pump’s own air be squeezed?`,
        String.raw`The pump starts each stroke with $$v+v_c$$ of air at $$p_0$$. Pushed fully in, it is squeezed into $$v_c$$.`,
        String.raw`Once the tyre is at $$p_0(v+v_c)/v_c$$, the pump can never get above it, and the valve stays shut.`,
      ],
      c: [
        String.raw`Count the air for one stroke. At the end, the gap and the tyre are at one shared pressure.`,
        String.raw`The balance $$p_{k+1}(V+v_c)=p_0(v+v_c)+p_kV$$ shows that $$p^*-p_k$$ shrinks by the factor $$V/(V+v_c)$$ every stroke.`,
        String.raw`Solve $$10\,p_0\,(2.0/2.02)^n\le7.0\,p_0$$ for $$n$$ with logarithms and round up to a whole stroke.`,
      ],
    },
  },
];
