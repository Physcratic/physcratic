import type { ArenaSeed } from "../arena-schema";

// Arena set F2, batch 10, electromagnetism and modern physics. Original Physcratic problems written on 8 December 2026.
// They have no source PDF and no figures.
const importedOn = "2026-12-08";

export const source10: ArenaSeed[] = [
  {
    id: "arena-heater-on-a-long-lead", title: "Heater on a Long Lead", topic: "Electromagnetism", tags: ["Electrical power", "Ohm’s law", "Series circuits"], importedOn, original: true,
    summary: "A heater runs through a long extension lead. Find the power it still gets and the lead resistance that cuts it to 64 percent.",
    statement: String.raw`Bob has an electric heater that gives $$2.3\ \mathrm{kW}$$ when it is connected straight to a $$230\ \mathrm V$$ supply. He plugs it into the same supply through a long extension lead. The two wires of the lead together have resistance $$r$$. Treat the supply as a steady voltage $$V_0$$ with no internal resistance, and treat the heater as a fixed resistance $$R$$. Ignore any change of resistance with temperature.

## (a)

Find the power delivered to the heater when it runs through the lead. Give it in terms of $$V_0$$, $$R$$ and $$r$$.

## (b)

Take $$V_0=230\ \mathrm V$$ and $$r=1.0\ \Omega$$. Find the power delivered to the heater, in kilowatts.

## (c)

Bob swaps the lead for a longer one. For what value of $$r$$ does the heater give only 64 percent of the power it gives when connected straight to the supply? Give $$r$$ in ohms.`,
    solution: String.raw`## (a)

The heater and the lead are in series, so the same current flows through both:

$$I=\frac{V_0}{R+r}.$$

The power delivered to the heater is $$I^2R$$. Setting $$r=0$$ has to give back $$V_0^2/R$$, the power with no lead, and the result below does.

$$\boxed{P=\frac{V_0^2R}{(R+r)^2}.}$$

## (b)

First find the heater’s resistance from its power on the bare supply:

$$R=\frac{V_0^2}{P_0}=\frac{(230\ \mathrm V)^2}{2300\ \mathrm W}=23\ \Omega.$$

Then

$$P=\frac{(230\ \mathrm V)^2(23\ \Omega)}{(24\ \Omega)^2}=2112\ \mathrm W.$$

For comparison, the lead itself takes $$I^2r=(9.6\ \mathrm A)^2(1.0\ \Omega)\approx92\ \mathrm W$$, and the supply gives less in total than before because the total resistance went up.

$$\boxed{P\approx2.1\ \mathrm{kW}.}$$

## (c)

Divide the result of part (a) by $$V_0^2/R$$:

$$\frac{P}{P_0}=\left(\frac{R}{R+r}\right)^2=0.64.$$

So $$R/(R+r)=0.80$$, which gives $$r=R/4$$.

The power goes as the square of the current, so 64 percent of the power means 80 percent of the current, not 64 percent of it. With $$R=23\ \Omega$$ this gives

$$\boxed{r=\frac{23\ \Omega}{4}\approx5.8\ \Omega.}$$`,
    hints: {
      a: [
        String.raw`The heater and the two wires of the lead carry the same current. What kind of connection is that?`,
        String.raw`The total resistance is $$R+r$$, so the current is $$V_0/(R+r)$$. Only the heater’s share of the power is wanted.`,
        String.raw`The power in the heater is $$I^2R$$ with $$I=V_0/(R+r)$$. Square the current and multiply by $$R$$.`,
      ],
      b: [
        String.raw`You need the heater’s resistance first. Use the power it gives on the bare supply.`,
        String.raw`On the bare supply $$P_0=V_0^2/R$$, so $$R=V_0^2/P_0=23\ \Omega$$.`,
        String.raw`Put $$R=23\ \Omega$$ and $$r=1.0\ \Omega$$ into $$V_0^2R/(R+r)^2$$ and convert watts to kilowatts.`,
      ],
      c: [
        String.raw`Compare the power through the lead with the power on the bare supply. Many factors cancel in the ratio.`,
        String.raw`The ratio is $$\left(R/(R+r)\right)^2$$. Set it equal to 0.64 and take the square root first.`,
        String.raw`From $$R/(R+r)=0.80$$ you get $$r=R/4$$. Use $$R=23\ \Omega$$.`,
      ],
    },
  },
  {
    id: "arena-a-magnet-and-a-ring", title: "A Magnet and a Ring", topic: "Electromagnetism", tags: ["Induction", "Magnetic forces", "Eddy currents"], importedOn, original: true,
    summary: "Four short questions on a magnet falling through a copper ring and a loop pulled across a field strip.",
    statement: String.raw`Each part below has numbered options. Answer with the number of the option you choose.

A thin copper ring is fixed in a horizontal plane. A bar magnet is held vertically above the centre of the ring, with its north pole pointing down, and is then released. It falls along the axis of the ring, passes through the ring and carries on below it. It never touches the ring. Ignore air resistance and the self-inductance of the ring. Clockwise and anticlockwise are as seen from above.

## (a)

While the magnet is above the ring and falling towards it, the current induced in the ring is

1. clockwise.
2. zero, because the magnet has not reached the ring yet.
3. anticlockwise.
4. anticlockwise, and it is largest at the moment the middle of the magnet is level with the ring.

## (b)

The magnet has passed through the ring and is below it, moving away. Its acceleration is

1. equal to $$g$$, because the current stops once the magnet is through the ring.
2. less than $$g$$, because the current in the ring now pulls the magnet back up.
3. greater than $$g$$, because the ring pushes the magnet away as it did on the way in.
4. greater than $$g$$, because the current in the ring has reversed, so the force on the magnet has reversed too.

## (c)

Now leave the magnet and ring aside. A square loop of wire lies flat on a horizontal table. Over a strip of the table, wider than the loop, there is a uniform vertical magnetic field, and there is no field anywhere else. A hand pulls the loop at a constant speed straight across the strip, at right angles to its edges, from the field-free table into the strip, across it and out the other side. There is no friction. The hand has to exert a horizontal force on the loop

1. at no time, because the speed does not change.
2. only while the loop is entirely inside the strip, where the flux through it is largest.
3. forward while the loop goes in, and backward while it comes out.
4. only while part of the loop is in the strip and part is out.

## (d)

Back to the falling magnet. The ring is replaced by a copper ring of the same diameter made from wire with twice the cross-sectional area. Compare the two rings at the same moment of the fall, with the magnet at the same point above the ring and moving at the same speed. With the thicker ring, the upward magnetic force on the magnet is

1. twice as big, because the current in the ring doubles.
2. the same, because the emf induced around the ring is the same.
3. four times as big, because the heating in the ring goes as the current squared.
4. half as big, because a ring with less resistance has a smaller emf.`,
    solution: String.raw`## (a)

Below the north pole the magnet’s field points down, away from the pole. As the magnet comes closer, the downward flux through the ring grows. The induced current opposes that change, so it makes an upward field inside the ring. A current that makes an upward field runs anticlockwise as seen from above.

Option 1 has the direction backwards. It comes from making the current’s field point the same way as the magnet’s field, instead of against the change. Option 2 forgets that the flux through the ring changes as soon as the magnet moves, with no contact needed. Option 4 has the right direction but the wrong timing. When the middle of the magnet is level with the ring the flux is at its largest and, for a moment, not changing, so the current is zero there.

$$\boxed{3}$$

## (b)

Below the ring the magnet’s field at the ring still points down, but the magnet is moving away, so the downward flux is shrinking. The induced current now runs clockwise and makes a downward field, as if the ring were trying to hold on to the magnet. The ring pulls the magnet back up, and the magnet’s acceleration is less than $$g$$.

The current has indeed reversed, but the motion relative to the ring has reversed as well. In both halves the force opposes the relative motion, so it points up both times. That is why option 4 fails. Option 3 treats the ring as if it always repels the magnet, and option 1 forgets that the flux keeps changing after the magnet is through.

$$\boxed{2}$$

## (c)

While the loop is wholly outside the strip, or wholly inside it, the flux through it does not change, so there is no emf and no current. The hand needs no horizontal force then. While the loop is going in, the flux grows, and the current in the leading edge, which is in the field, gives a force against the motion. While the loop comes out, the flux shrinks, the current reverses, and now it is the trailing edge that is in the field. The force is again against the motion. So the hand pulls forward both while the loop goes in and while it comes out.

Option 1 forgets the magnetic drag, which the hand has to balance to keep the speed constant. Option 2 confuses a large flux with a changing flux. Option 3 makes the same sign mistake as option 4 of part (b).

$$\boxed{4}$$

## (d)

The emf around the ring depends only on how fast the flux changes, which is the same at the matching moment. Twice the cross-sectional area halves the resistance of the ring, so the current doubles. The force between the magnet and the ring is proportional to the current in the ring, so it doubles.

Option 2 forgets that the current, not the emf, sets the force. Option 3 mixes up force with heating power. The heating does double here, since $$\mathcal E^2/R$$ doubles, but the force is linear in the current. Option 4 has the resistance changing the emf, but the emf is set by the moving magnet alone.

$$\boxed{1}$$`,
    hints: {
      a: [
        String.raw`The induced current always opposes the change in flux through the ring, not the flux itself.`,
        String.raw`Find which way the magnet’s field points at the ring and whether the flux is growing or shrinking as the magnet falls.`,
        String.raw`The downward flux grows, so the ring makes an upward field. Use the right-hand rule to turn that into a direction seen from above.`,
      ],
      b: [
        String.raw`Ask which way the relative motion of the magnet and the ring goes once the magnet is below the ring.`,
        String.raw`The downward flux through the ring is now shrinking. The current reverses, so think about what it does to the magnet.`,
        String.raw`In both halves of the fall the force opposes the relative motion. Below the ring the magnet moves away, so the ring pulls it back.`,
      ],
      c: [
        String.raw`A current flows in the loop only while the flux through the loop changes. When does that happen?`,
        String.raw`Split the crossing into stages: going in, wholly inside, coming out. Check the flux change in each.`,
        String.raw`The magnetic force always opposes the motion of the loop, so the hand pulls forward in each stage where there is a current.`,
      ],
      d: [
        String.raw`Separate what depends on the moving magnet, the emf, from what depends on the ring, its resistance.`,
        String.raw`A wire with twice the cross-sectional area and the same length has half the resistance.`,
        String.raw`The emf is the same, the current doubles, and the force on the magnet is proportional to the current in the ring.`,
      ],
    },
  },
  {
    id: "arena-sliding-rod-and-capacitor", title: "Sliding Rod and Capacitor", topic: "Electromagnetism", tags: ["Induction", "Capacitance", "Magnetic braking"], importedOn, original: true,
    summary: "A rod slides on rails and charges a capacitor through a resistor. Find its final speed, the heat and the best capacitor.",
    statement: String.raw`Two long straight rails lie parallel in a horizontal plane, a distance $$L$$ apart. A uniform magnetic field $$B$$ points vertically through the plane of the rails. At one end the rails are joined through a resistor of resistance $$R$$ in series with a capacitor of capacitance $$C$$, which starts uncharged. A metal rod of mass $$m$$ lies across the rails at right angles to them. The rod is given a speed $$v_0$$ along the rails, away from the resistor end, and is then left to itself. It slides without friction and stays at right angles to the rails. The rails and the rod have no resistance, and the self-inductance of the circuit can be ignored.

## (a)

Find the speed of the rod after a long time. Give it in terms of the quantities defined above.

## (b)

Find the total heat produced in the resistor. Give it in terms of the quantities defined above.

## (c)

Take $$m=0.20\ \mathrm{kg}$$, $$B=0.50\ \mathrm T$$ and $$L=0.40\ \mathrm m$$. Bob may pick any capacitor. Which capacitance $$C$$ makes the energy stored in the capacitor at the end as large as possible? Give $$C$$ in farads.`,
    solution: String.raw`## (a)

The moving rod has an emf $$BLv$$. A current $$I$$ flows round the circuit and charges the capacitor, and the field pushes on the rod with a force $$BIL$$ against its motion. Newton’s second law for the rod is

$$m\frac{\mathrm dv}{\mathrm dt}=-BLI=-BL\frac{\mathrm dq}{\mathrm dt},$$

where $$q$$ is the charge on the capacitor. Integrate from the start to the end:

$$m(v_0-v_f)=BLq_f.$$

The current stops when the capacitor’s voltage equals the emf, $$q_f/C=BLv_f$$. After that there is no current and no force, so the rod never stops but keeps a steady speed $$v_f$$. Put $$q_f=CBLv_f$$ into the line above:

$$\boxed{v_f=\frac{mv_0}{m+CB^2L^2}.}$$

## (b)

All the energy that is neither kinetic energy of the rod nor stored in the capacitor has become heat in the resistor. Write $$k=CB^2L^2$$, so that $$v_f=mv_0/(m+k)$$. The capacitor stores

$$\frac{q_f^2}{2C}=\frac12CB^2L^2v_f^2=\frac12k\,v_f^2.$$

So

$$Q=\frac12mv_0^2-\frac12mv_f^2-\frac12kv_f^2=\frac12mv_0^2-\frac12(m+k)\frac{m^2v_0^2}{(m+k)^2}=\frac12mv_0^2\,\frac{k}{m+k}.$$

The resistance does not appear. A larger $$R$$ makes the current smaller but makes it last longer, and the total heat comes out the same. Putting back $$k=CB^2L^2$$,

$$\boxed{Q=\frac{mv_0^2CB^2L^2}{2(m+CB^2L^2)}.}$$

## (c)

The energy stored at the end is

$$U=\frac12k\,v_f^2=\frac12\,\frac{k\,m^2v_0^2}{(m+k)^2}.$$

As a function of $$k$$ this is zero at $$k=0$$ and goes to zero again for large $$k$$, so it has a largest value in between. Setting $$\mathrm dU/\mathrm dk=0$$ gives $$(m+k)-2k=0$$, so $$k=m$$, which means

$$C=\frac{m}{B^2L^2}=\frac{0.20}{(0.50)^2(0.40)^2}\ \mathrm F.$$

With this choice the capacitor ends up with a quarter of the starting kinetic energy, the rod keeps a quarter, and half becomes heat.

$$\boxed{C=5.0\ \mathrm F.}$$`,
    hints: {
      a: [
        String.raw`The current stops for good once nothing drives it. When does the capacitor’s voltage cancel the rod’s emf?`,
        String.raw`The force on the rod is $$BIL$$ and $$I=\mathrm dq/\mathrm dt$$. Integrate Newton’s second law over the whole motion to link the speed lost to the charge that flowed.`,
        String.raw`You have $$m(v_0-v_f)=BLq_f$$ and $$q_f=CBLv_f$$. Solve these two for $$v_f$$.`,
      ],
      b: [
        String.raw`Energy is conserved overall. The heat is the starting kinetic energy minus everything that is left at the end.`,
        String.raw`At the end the rod has $$\tfrac12mv_f^2$$ and the capacitor holds $$q_f^2/(2C)=\tfrac12CB^2L^2v_f^2$$.`,
        String.raw`Subtract both from $$\tfrac12mv_0^2$$ using $$v_f$$ from part (a). Check whether $$R$$ is left in your answer.`,
      ],
      c: [
        String.raw`Write the final energy in the capacitor as a function of $$C$$ and look at what happens for very small and very large $$C$$.`,
        String.raw`With $$k=CB^2L^2$$ the stored energy is $$\tfrac12km^2v_0^2/(m+k)^2$$. Find the $$k$$ that makes it largest.`,
        String.raw`The best choice is $$k=m$$, so $$C=m/(B^2L^2)$$. Put in the numbers.`,
      ],
    },
  },
  {
    id: "arena-electron-and-photon-wavelengths", title: "Electron and Photon Wavelengths", topic: "Modern physics", tags: ["de Broglie waves", "Electromagnetic waves"], importedOn, original: true,
    summary: "Compare the energy of a photon with that of an electron that has the same wavelength, then turn the question round.",
    statement: String.raw`An electron starts from rest and is accelerated through a potential difference $$V$$. Its speed stays far below the speed of light, so treat it without relativity. A photon has the same wavelength as the electron’s de Broglie wavelength. Use $$h=6.63\times10^{-34}\ \mathrm{J\,s}$$ for the Planck constant, $$m=9.11\times10^{-31}\ \mathrm{kg}$$ for the electron’s mass, $$e=1.60\times10^{-19}\ \mathrm C$$ for its charge and $$c=3.00\times10^8\ \mathrm{m/s}$$.

## (a)

Take $$V=150\ \mathrm V$$. Find the electron’s de Broglie wavelength, in nanometres.

## (b)

Let $$K$$ be the electron’s kinetic energy. Find the ratio of the photon’s energy to $$K$$, in terms of $$m$$, $$c$$ and $$K$$.

## (c)

For what accelerating potential difference $$V$$ is the photon’s energy 50 times the electron’s kinetic energy? Give $$V$$ in volts.`,
    solution: String.raw`## (a)

The electron gains kinetic energy $$K=eV$$, and without relativity its momentum is $$p=\sqrt{2mK}$$. The de Broglie wavelength is

$$\lambda=\frac hp=\frac h{\sqrt{2meV}}=\frac{6.63\times10^{-34}}{\sqrt{2(9.11\times10^{-31})(1.60\times10^{-19})(150)}}\ \mathrm m=1.00\times10^{-10}\ \mathrm m.$$

$$\boxed{\lambda\approx0.10\ \mathrm{nm}.}$$

## (b)

The photon has energy $$E=hc/\lambda=pc$$, with the same $$p$$ as the electron because the wavelengths match. So

$$\frac EK=\frac{c\sqrt{2mK}}{K}.$$

The electron’s rest energy $$mc^2$$ is far larger than $$K$$ when relativity can be ignored, so the photon always carries much more energy than the electron. As a single square root,

$$\boxed{\frac EK=\sqrt{\frac{2mc^2}{K}}.}$$

## (c)

Set the ratio of part (b) equal to 50:

$$\frac{2mc^2}{K}=2500,\qquad K=\frac{2mc^2}{2500}.$$

With the given values $$mc^2=8.20\times10^{-14}\ \mathrm J$$, which is $$5.12\times10^5\ \mathrm{eV}$$. So $$K=410\ \mathrm{eV}$$ and $$V=K/e$$.

This $$K$$ is under a thousandth of $$mc^2$$, so leaving out relativity is fine. The potential difference is

$$\boxed{V\approx410\ \mathrm V.}$$`,
    hints: {
      a: [
        String.raw`The electron’s kinetic energy is $$eV$$. Turn that into a momentum, then into a wavelength.`,
        String.raw`Without relativity $$K=p^2/(2m)$$, so $$p=\sqrt{2meV}$$. The de Broglie wavelength is $$h/p$$.`,
        String.raw`Work out $$h/\sqrt{2meV}$$ with the given constants in SI units and convert metres to nanometres.`,
      ],
      b: [
        String.raw`Equal wavelengths mean equal momenta. How is a photon’s energy related to its momentum?`,
        String.raw`The photon has $$E=pc$$. The electron has $$K=p^2/(2m)$$, so $$p=\sqrt{2mK}$$.`,
        String.raw`Divide $$c\sqrt{2mK}$$ by $$K$$ and tidy it into a single square root.`,
      ],
      c: [
        String.raw`Use the ratio from part (b) and run it backwards to find the kinetic energy.`,
        String.raw`Square the ratio: $$2mc^2/K=50^2$$. This gives $$K$$ in terms of the rest energy $$mc^2$$.`,
        String.raw`Find $$mc^2$$ with the given constants, divide $$2mc^2$$ by 2500 and then divide by $$e$$ to get volts.`,
      ],
    },
  },
  {
    id: "arena-photon-hits-a-free-electron", title: "Photon Hits a Free Electron", topic: "Modern physics", tags: ["Relativistic kinematics", "Momentum conservation", "Energy conservation"], importedOn, original: true,
    summary: "An X-ray photon bounces straight back off a free electron. Find its new wavelength and the share the electron takes.",
    statement: String.raw`An X-ray photon of wavelength $$\lambda$$ hits a free electron that is at rest. The photon bounces straight back along its line of approach, and the electron moves off forward along the same line. The electron can end up fast, so use relativistic energy and momentum for it. The electron’s mass is $$m$$, the Planck constant is $$h$$ and the speed of light is $$c$$. For numbers use $$h=6.63\times10^{-34}\ \mathrm{J\,s}$$, $$m=9.11\times10^{-31}\ \mathrm{kg}$$, $$c=3.00\times10^8\ \mathrm{m/s}$$ and $$e=1.60\times10^{-19}\ \mathrm C$$.

## (a)

Find the wavelength $$\lambda'$$ of the photon after it bounces back, in terms of $$\lambda$$, $$h$$, $$m$$ and $$c$$.

## (b)

Take $$\lambda=50\ \mathrm{pm}$$. Find the kinetic energy of the electron afterwards, in keV.

## (c)

For what incident wavelength $$\lambda$$ does the electron take one third of the incoming photon’s energy? Give $$\lambda$$ in picometres.`,
    solution: String.raw`## (a)

Let $$E=hc/\lambda$$ and $$E'=hc/\lambda'$$ be the photon energies before and after, and $$p$$ the electron’s momentum afterwards. Take forward as positive. The photon’s momentum goes from $$E/c$$ to $$-E'/c$$, so momentum conservation gives

$$pc=E+E'.$$

Energy conservation, with the electron’s energy $$\sqrt{p^2c^2+m^2c^4}$$, gives

$$E+mc^2=E'+\sqrt{p^2c^2+m^2c^4}.$$

Move $$E'$$ to the left, square, and put in $$p^2c^2=(E+E')^2$$:

$$(E-E')^2+2mc^2(E-E')+m^2c^4=(E+E')^2+m^2c^4,$$

$$2mc^2(E-E')=4EE',\qquad \frac1{E'}-\frac1E=\frac2{mc^2}.$$

Multiply by $$hc$$:

$$\boxed{\lambda'=\lambda+\frac{2h}{mc}.}$$

## (b)

With the given constants $$h/(mc)=2.43\ \mathrm{pm}$$, so $$\lambda'=50+4.85=54.85\ \mathrm{pm}$$. The electron’s kinetic energy is what the photon lost:

$$K=hc\left(\frac1\lambda-\frac1{\lambda'}\right)=(1.989\times10^{-25}\ \mathrm{J\,m})\left(\frac1{50\times10^{-12}}-\frac1{54.85\times10^{-12}}\right)=3.52\times10^{-16}\ \mathrm J.$$

Divide by $$e$$ to get electronvolts.

$$\boxed{K\approx2.2\ \mathrm{keV}.}$$

## (c)

The electron’s share of the incoming photon’s energy $$E$$ is

$$\frac{E-E'}{E}=1-\frac{\lambda}{\lambda'}=\frac{2h/(mc)}{\lambda+2h/(mc)}.$$

Set this equal to $$\tfrac13$$. Then $$\lambda+2h/(mc)=6h/(mc)$$, so $$\lambda=4h/(mc)$$.

A longer wavelength gives the electron a smaller share. For visible light near $$500\ \mathrm{nm}$$ the share is below one part in $$10^5$$. For the one third share the answer is

$$\boxed{\lambda=\frac{4h}{mc}\approx9.7\ \mathrm{pm}.}$$`,
    hints: {
      a: [
        String.raw`Use conservation of both momentum and energy, with the electron treated relativistically. The photon reverses, so watch the sign of its momentum.`,
        String.raw`Momentum gives $$pc=E+E'$$. Energy gives $$E+mc^2=E'+\sqrt{p^2c^2+m^2c^4}$$. Eliminate $$p$$.`,
        String.raw`After squaring you reach $$2mc^2(E-E')=4EE'$$. Divide by $$2mc^2EE'$$ and use $$E=hc/\lambda$$.`,
      ],
      b: [
        String.raw`The electron’s kinetic energy is the energy the photon lost in the bounce.`,
        String.raw`Find $$\lambda'$$ from part (a) with $$h/(mc)\approx2.43\ \mathrm{pm}$$. Then compare the two photon energies.`,
        String.raw`Work out $$hc(1/\lambda-1/\lambda')$$ in joules and divide by $$1.60\times10^{-19}$$ and then by 1000.`,
      ],
      c: [
        String.raw`Write the electron’s share of the incoming photon’s energy as a ratio of the wavelengths before and after.`,
        String.raw`The share of the incoming energy is $$1-\lambda/\lambda'$$, and $$\lambda'-\lambda=2h/(mc)$$ from part (a).`,
        String.raw`Set $$(2h/mc)/(\lambda+2h/mc)=1/3$$ and solve for $$\lambda$$. Then put in $$h/(mc)$$ in picometres.`,
      ],
    },
  },
];
