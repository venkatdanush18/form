"""Hand-written part layouts for the objects FORM suggests, so they build without waiting for a model.

Sizes here are typical values chosen for teaching. They are labelled as estimates unless
the research step finds a matching figure in a source. For place "at", target holds x,y,z.
A ring adds its axis and radius: "0,35,0,y300" is a circle of radius 300 around a vertical line.
Columns: name|system|role|shape|axis|w|h|d|material|place|target|count|pattern|detail
"""

from __future__ import annotations

import re

from . import templates
from .research import terms

DESK_FAN = """mm
Base|Support|Weighted foot that keeps the fan upright.|cylinder|y|210|32|210|plastic|base||1|single|0
Rubber feet|Support|Grip the desk and absorb vibration.|cylinder|y|22|6|22|rubber|below|Base|4|corners|0
Weight plate|Support|Steel mass that lowers the centre of gravity.|cylinder|y|170|12|170|steel|inside|Base|1|single|0
Control buttons|Electrical|Select the motor speed.|box|y|20|7|14|plastic|above|Base|3|row|0
Stand|Support|Carries the motor head and hides the wiring.|tube|y|34|170|34|plastic|above|Base|1|single|0
Tilt joint|Support|Lets the head tilt and holds it in place.|cylinder|x|46|40|40|dark-metal|above|Stand|1|single|0
Motor housing|Drive|Encloses and cools the electric motor.|cylinder|z|116|116|110|plastic|above|Tilt joint|1|single|0
Rear bearing|Drive|Supports the back end of the shaft.|tube|z|26|26|9|steel|inside|Motor housing|1|single|0
Stator|Drive|Copper windings that create a rotating magnetic field.|windings|z|96|96|44|copper|inside|Motor housing|1|single|12
Front bearing|Drive|Supports the shaft behind the blades.|tube|z|26|26|9|steel|inside|Motor housing|1|single|0
Rotor|Drive|Turns inside the stator and drives the shaft.|finned|z|44|44|40|steel|inside|Stator|1|single|8
Shaft|Drive|Carries torque from the rotor to the blades.|shaft|z|8|8|150|steel|through|Rotor|1|single|0
Rear grille|Guard|Keeps fingers away from the back of the blades.|cage|z|330|330|26|steel|front|Motor housing|1|single|32
Blades|Airflow|Push air forward as the shaft turns.|blades|z|290|290|52|plastic|front|Rear grille|1|single|3
Front grille|Guard|Keeps fingers away from the front of the blades.|cage|z|330|330|40|steel|front|Blades|1|single|36
Badge|Guard|Cap that covers the centre of the front grille.|cylinder|z|56|56|6|aluminium|front|Front grille|1|single|0"""

WIND_TURBINE = """m
Foundation|Structure|Buried concrete slab that resists overturning.|cylinder|y|18|2.4|18|concrete|base||1|single|0
Anchor bolts|Structure|Clamp the tower flange to the foundation.|bolt|y|0.4|0.8|0.4|steel|above|Foundation|12|ring|0
Tower|Structure|Tapered steel tube that lifts the rotor into faster wind.|cone|y|4.6|80|4.6|white-paint|above|Foundation|1|single|0
Power cable|Electrical|Carries electricity down the tower.|cable|y|0.8|70|0.3|rubber|inside|Tower|1|single|0
Yaw drive|Control|Turns the nacelle to face the wind.|gear|y|3.2|0.7|3.2|steel|above|Tower|1|single|40
Nacelle|Drivetrain|Weather cover around the drivetrain.|box|z|4.2|4.2|11|white-paint|above|Yaw drive|1|single|0
Transformer|Electrical|Raises voltage for the grid.|finned|y|1.8|2|1.8|dark-metal|inside|Nacelle|1|single|9
Generator|Electrical|Turns shaft rotation into electricity.|windings|z|2.2|2.2|2|copper|inside|Nacelle|1|single|18
High-speed shaft|Drivetrain|Links the gearbox to the generator.|shaft|z|0.4|0.4|0.9|steel|inside|Nacelle|1|single|0
Brake|Control|Holds the rotor still for service.|cylinder|z|1.2|1.2|0.2|dark-metal|inside|Nacelle|1|single|0
Gearbox|Drivetrain|Raises slow rotor speed to generator speed.|gear|z|2.2|2.2|1.6|steel|inside|Nacelle|1|single|32
Low-speed shaft|Drivetrain|Carries torque from the hub to the gearbox.|shaft|z|0.9|0.9|1.8|steel|inside|Nacelle|1|single|0
Main bearing|Drivetrain|Carries the weight and thrust of the rotor.|tube|z|2|2|0.6|steel|front|Nacelle|1|single|0
Blades|Rotor|Airfoils that turn wind into rotation.|blades|z|80|80|2.6|white-paint|front|Main bearing|1|single|3
Hub|Rotor|Joins the blades to the low-speed shaft.|dome|z|3.7|3.7|2|white-paint|front|Blades|1|single|0
Anemometer|Control|Measures wind speed for the controller.|cone|y|0.5|1.2|0.5|dark-metal|above|Nacelle|1|single|0"""

DAM = """m
Foundation|Structure|Bedrock and grouted base that carries the dam.|box|x|420|30|240|stone|base||1|single|0
Dam|Structure|Gravity wall whose weight resists the water.|wedge|x|380|220|200|concrete|above|Foundation|1|single|0
Crest road|Structure|Road and access along the top of the dam.|panel|y|380|3|14|concrete|above|Dam|1|single|0
Reservoir|Water|Stored water that supplies pressure to the turbines.|box|x|360|180|90|water|behind|Dam|1|single|0
Intake towers|Water|Take water in at chosen depths.|tube|y|22|120|22|concrete|inside|Reservoir|4|row|0
Trash rack|Water|Stops debris before it reaches the penstocks.|frame|z|40|30|4|steel|inside|Reservoir|1|single|0
Spillway gates|Control|Release flood water in a controlled way.|panel|z|16|14|2|painted-metal|above|Crest road|6|row|0
Powerhouse|Power|Hall that shelters the turbines and generators.|box|x|300|34|40|concrete|front|Dam|1|single|0
Penstocks|Water|Pressure pipes from the reservoir to the turbines.|tube|z|9|9|38|steel|behind|Powerhouse|6|row|0
Turbines|Power|Spin as pressurised water passes through.|blades|y|9|4|9|steel|inside|Powerhouse|1|single|13
Turbine shaft|Power|Carries rotation up to the generator.|shaft|y|1.6|16|1.6|steel|inside|Powerhouse|1|single|0
Generator|Power|Turns shaft rotation into electricity.|windings|y|13|7|13|copper|inside|Powerhouse|1|single|20
Transformers|Power|Raise the voltage for transmission lines.|finned|y|7|8|7|dark-metal|front|Powerhouse|6|row|9
Transmission towers|Power|Carry the power lines away from the plant.|lattice|y|14|48|14|steel|above|Powerhouse|3|row|0"""

REACTOR = """m
Base mat|Containment|Thick concrete raft under the containment.|cylinder|y|48|4|48|concrete|base||1|single|0
Containment|Containment|Sealed concrete shell around the primary system.|cylinder|y|44|50|44|concrete|above|Base mat|1|single|0
Containment dome|Containment|Closes the top of the containment shell.|dome|y|44|18|44|concrete|above|Containment|1|single|0
Reactor vessel|Primary system|Thick steel vessel that holds the core.|cylinder|y|4.6|12.5|4.6|steel|inside|Containment|1|single|0
Fuel assemblies|Core|Bundles of fuel rods that release heat.|box|y|0.9|4|0.9|dark-metal|inside|Reactor vessel|4|corners|0
Control rods|Core|Absorb neutrons to control the reaction.|cylinder|y|0.12|4.4|0.12|steel|inside|Reactor vessel|8|ring|0
Vessel head|Primary system|Removable lid used during refuelling.|dome|y|4.6|2|4.6|steel|above|Reactor vessel|1|single|0
Coolant pipes|Primary system|Carry hot, pressurised water to the steam generators.|tube|x|5|0.9|0.9|steel|right|Reactor vessel|1|single|0
Coolant return|Primary system|Brings cooled water back to the vessel.|tube|x|5|0.9|0.9|steel|left|Reactor vessel|1|single|0
Steam generator|Steam system|Passes heat to clean water and makes steam.|cylinder|y|4.2|20|4.2|steel|right|Coolant pipes|1|single|0
Heat exchanger tubes|Steam system|Thin tubes that separate the two water loops.|tube|y|0.4|12|0.4|copper|inside|Steam generator|6|ring|0
Pressurizer|Primary system|Keeps the coolant from boiling.|cylinder|y|2.4|12|2.4|steel|left|Coolant return|1|single|0
Coolant pump|Primary system|Circulates water through the core.|finned|y|2.4|5|2.4|painted-metal|above|Coolant return|1|single|8
Turbine hall|Power|Building for the turbine and generator.|box|x|60|24|26|concrete|right|Base mat|1|single|0
Steam turbine|Power|Steam expands through its blades and turns the shaft.|blades|x|22|7|7|steel|inside|Turbine hall|1|single|18
Generator|Power|Turns shaft rotation into electricity.|windings|x|10|5|5|copper|inside|Turbine hall|1|single|16
Condenser|Steam system|Cools spent steam back into water.|box|x|12|8|9|painted-metal|inside|Turbine hall|1|single|0"""

BICYCLE = """mm
Frame|Structure|Joined tubes that connect the wheels, seat and steering.|bikeframe|z|45|600|1000|painted-metal|at|0,600,-20|1|single|0
Rear tire|Wheels|Grips the road and cushions bumps.|tire|x|40|690|690|rubber|at|0,345,-510|1|single|36
Rear wheel|Wheels|Spoked wheel driven by the chain.|wheel|x|26|606|606|aluminium|inside|Rear tire|1|single|28
Front tire|Wheels|Grips the road and steers the bicycle.|tire|x|40|690|690|rubber|at|0,345,540|1|single|36
Front wheel|Wheels|Spoked wheel held by the fork.|wheel|x|26|606|606|aluminium|inside|Front tire|1|single|28
Fork|Steering|Holds the front wheel and turns with the handlebar.|fork|y|110|560|90|painted-metal|at|0,625,500|1|single|0
Handlebar|Steering|Turns the fork and carries the brake levers.|handlebar|x|600|90|150|aluminium|at|0,985,440|1|single|0
Grips|Steering|Soft covers for the rider's hands.|cylinder|x|120|34|34|rubber|at|240,960,390|2|mirror|0
Brake levers|Brakes|Pull the cables that close the brakes.|beam|x|90|14|22|aluminium|at|190,950,450|2|mirror|0
Seat post|Structure|Slides in the frame to set the seat height.|cylinder|y|27|200|27|aluminium|at|0,930,-200|1|single|0
Saddle|Structure|Supports the rider's weight.|dome|y|150|60|260|leather|above|Seat post|1|single|0
Chainring|Drivetrain|Toothed wheel turned by the pedals.|gear|x|6|180|180|steel|at|45,300,-60|1|single|44
Right crank arm|Drivetrain|Carries the right foot's force to the chainring.|beam|y|16|190|26|aluminium|at|70,215,-60|1|single|0
Left crank arm|Drivetrain|Carries the left foot's force across the axle to the chainring.|beam|y|16|190|26|aluminium|at|-70,385,-60|1|single|0
Crank axle|Drivetrain|Joins both crank arms through the frame.|shaft|x|150|22|22|steel|at|0,300,-60|1|single|0
Right pedal|Drivetrain|Platform for the right foot.|box|x|90|22|70|plastic|at|125,130,-60|1|single|0
Left pedal|Drivetrain|Platform for the left foot, half a turn behind the right.|box|x|90|22|70|plastic|at|-125,470,-60|1|single|0
Rear sprocket|Drivetrain|Receives chain force and turns the rear wheel.|gear|x|24|100|100|steel|at|38,345,-510|1|single|18
Chain|Drivetrain|Carries force from the chainring to the rear sprocket.|frame|x|6|150|600|dark-metal|at|45,320,-285|1|single|0"""

MOTORCYCLE = """mm
Frame|Structure|Steel tubes that hold the engine, seat and steering.|bikeframe|z|220|560|1050|painted-metal|at|0,560,-60|1|single|0
Rear tire|Wheels|Transfers engine force to the road.|tire|x|170|640|640|rubber|at|0,320,-700|1|single|34
Rear wheel|Wheels|Cast wheel driven by the chain.|wheel|x|120|440|440|aluminium|inside|Rear tire|1|single|7
Front tire|Wheels|Steers and provides most of the braking grip.|tire|x|120|640|640|rubber|at|0,320,720|1|single|34
Front wheel|Wheels|Cast wheel held by the fork.|wheel|x|85|440|440|aluminium|inside|Front tire|1|single|7
Fork|Steering|Telescopic legs that steer and absorb bumps.|fork|y|230|700|110|aluminium|at|0,660,670|1|single|0
Handlebar|Steering|Turns the fork and carries the controls.|handlebar|x|760|120|210|dark-metal|at|0,1050,560|1|single|0
Headlight|Electrical|Lights the road ahead.|dome|z|180|180|120|glass|at|0,900,790|1|single|0
Fuel tank|Fuel system|Stores fuel above the engine.|sphere|z|300|250|500|painted-metal|at|0,900,190|1|single|0
Seat|Structure|Supports the rider and passenger.|box|z|270|90|640|leather|at|0,850,-350|1|single|0
Crankcase|Engine|Encloses the crankshaft and gearbox.|box|z|330|240|400|aluminium|at|0,420,30|1|single|0
Crankshaft|Engine|Turns piston motion into rotation.|shaft|x|250|90|90|steel|inside|Crankcase|1|single|0
Gearbox|Engine|Matches engine speed to road speed.|gear|x|150|120|120|steel|inside|Crankcase|1|single|24
Cylinder|Engine|Finned barrel in which the piston moves.|finned|y|210|190|210|aluminium|at|0,630,100|1|single|10
Piston|Engine|Pushed down by burning fuel to turn the crankshaft.|cylinder|y|86|64|86|aluminium|inside|Cylinder|1|single|0
Exhaust pipe|Exhaust|Carries hot gas away and quiets it.|cylinder|z|110|110|760|steel|at|210,330,-420|1|single|0
Brake discs|Brakes|Spinning discs that the brake pads clamp.|tube|x|6|300|300|steel|at|75,320,720|2|mirror|0
Rear shocks|Suspension|Springs that absorb bumps at the rear wheel.|coil|y|60|320|60|steel|at|135,580,-560|2|mirror|9
Chain|Drivetrain|Carries engine force to the rear wheel.|frame|x|18|110|700|dark-metal|at|-110,340,-360|1|single|0"""

CAR = """mm
Chassis|Structure|Load-bearing floor that joins the axles and body.|box|z|1500|120|3900|steel|at|0,300,0|1|single|0
Body|Structure|Painted shell with openings for the windows.|carbody|z|1800|1150|4400|painted-metal|at|0,900,0|1|single|0
Front tires|Wheels|Steer the car and grip the road.|tire|x|215|650|650|rubber|at|800,325,1330|2|mirror|36
Rear tires|Wheels|Support the rear and grip the road.|tire|x|215|650|650|rubber|at|800,325,-1330|2|mirror|36
Front wheels|Wheels|Alloy wheels that carry the front tires.|wheel|x|200|440|440|aluminium|at|805,325,1330|2|mirror|10
Rear wheels|Wheels|Alloy wheels that carry the rear tires.|wheel|x|200|440|440|aluminium|at|805,325,-1330|2|mirror|10
Brake discs|Brakes|Discs that the brake pads squeeze to slow the car.|tube|x|24|300|300|steel|at|670,325,1330|2|mirror|0
Suspension springs|Suspension|Absorb bumps at the front wheels.|coil|y|130|380|130|steel|at|560,560,1330|2|mirror|7
Engine block|Powertrain|Houses the cylinders and burns fuel for power.|box|z|520|440|560|aluminium|at|0,620,1420|1|single|0
Pistons|Powertrain|Pushed by burning fuel to turn the crankshaft.|cylinder|y|84|80|84|aluminium|inside|Engine block|4|row|0
Crankshaft|Powertrain|Turns piston motion into rotation.|shaft|z|90|90|480|steel|inside|Engine block|1|single|0
Gearbox|Powertrain|Matches engine speed to road speed.|cone|z|380|360|600|aluminium|behind|Engine block|1|single|0
Drive shaft|Powertrain|Carries torque to the rear axle.|shaft|z|80|80|1500|steel|at|0,460,-340|1|single|0
Differential|Powertrain|Splits torque between the rear wheels.|sphere|x|280|260|260|dark-metal|at|0,400,-1330|1|single|0
Radiator|Cooling|Sheds engine heat into the air.|frame|z|680|440|50|aluminium|at|0,640,1960|1|single|0
Battery|Electrical|Starts the engine and powers the electronics.|box|x|270|190|175|plastic|at|480,720,1650|1|single|0
Front seats|Cabin|Support the driver and passenger.|box|y|480|620|520|fabric|at|380,720,60|2|mirror|0
Rear seat|Cabin|Seats the rear passengers.|box|x|1250|560|480|fabric|at|0,700,-820|1|single|0
Steering wheel|Cabin|Turns the front wheels.|torus|z|370|370|40|leather|at|380,930,520|1|single|0
Fuel tank|Powertrain|Stores fuel under the rear seat.|box|x|900|200|420|plastic|at|0,470,-1750|1|single|0"""

DRILL = """mm
Motor housing|Body|Holds the motor and gearbox in line with the bit.|cylinder|z|66|66|130|plastic|at|0,205,-15|1|single|0
Handle|Body|Grip that also carries the wires to the switch.|box|y|38|125|48|rubber|at|0,115,-30|1|single|0
Battery pack|Power|Removable pack that slides onto the handle.|box|y|76|54|116|plastic|at|0,27,-22|1|single|0
Battery cells|Power|Lithium-ion cells that store the energy.|cylinder|z|18|18|65|steel|inside|Battery pack|3|row|0
Torque collar|Drive|Sets the force at which the clutch slips.|gear|z|60|60|26|dark-metal|front|Motor housing|1|single|24
Chuck|Drive|Clamps the drill bit.|cone|z|44|44|42|dark-metal|front|Torque collar|1|single|0
Drill bit|Drive|Cuts the hole.|shaft|z|8|8|80|steel|front|Chuck|1|single|0
Trigger|Controls|Sets the motor speed.|box|y|16|34|16|plastic|at|0,150,1|1|single|0
Trigger switch|Controls|Turns finger pressure into a speed signal.|box|y|18|30|26|plastic|inside|Handle|1|single|0
Control board|Controls|Switches battery current to the motor.|circuit|y|26|4|36|plastic|inside|Handle|1|single|0
Stator|Motor|Creates the magnetic field that turns the rotor.|windings|z|50|50|44|copper|inside|Motor housing|1|single|9
Rotor|Motor|Spins inside the stator and drives the gears.|finned|z|26|26|40|steel|inside|Stator|1|single|8
Planetary gearbox|Drive|Trades motor speed for torque.|gear|z|48|48|30|steel|inside|Motor housing|1|single|28
Cooling fan|Motor|Pulls air over the windings.|blades|z|46|46|10|plastic|inside|Motor housing|1|single|9"""

CHAIR = """mm
Seat cushion|Seat|Padded surface that supports the sitter.|box|y|500|80|480|fabric|at|0,480,20|1|single|0
Seat plate|Seat|Rigid plate that joins the cushion to the mechanism.|box|y|420|16|400|wood|below|Seat cushion|1|single|0
Tilt mechanism|Mechanism|Lets the seat and back recline.|box|y|170|50|230|dark-metal|below|Seat plate|1|single|0
Tilt spring|Mechanism|Resists the recline.|coil|z|34|34|120|steel|inside|Tilt mechanism|1|single|9
Gas lift|Mechanism|Gas spring that raises and lowers the seat.|cylinder|y|50|230|50|dark-metal|below|Tilt mechanism|1|single|0
Piston rod|Mechanism|Slides in the gas lift as the height changes.|shaft|y|22|150|22|steel|inside|Gas lift|1|single|0
Base hub|Base|Joins the five legs to the gas lift.|cylinder|y|90|60|90|plastic|at|0,115,0|1|single|0
Base legs|Base|Five spokes that spread the load.|blades|y|660|40|660|plastic|at|0,95,0|1|single|5
Casters|Base|Rolling wheels at the leg ends.|wheel|x|45|70|70|plastic|at|0,35,0,y300|5|ring|6
Back support bar|Back|Connects the backrest to the mechanism.|beam|y|60|330|24|dark-metal|at|0,535,-262|1|single|0
Backrest|Back|Supports the back.|box|y|460|560|60|fabric|at|0,860,-240|1|single|0
Armrest posts|Arms|Hold the arm pads at the right height.|beam|y|30|230|60|plastic|at|270,560,0|2|mirror|0
Arm pads|Arms|Support the forearms.|box|z|80|28|250|rubber|at|270,688,0|2|mirror|0
Height lever|Controls|Opens the gas lift valve.|cylinder|x|180|12|12|dark-metal|at|160,400,60|1|single|0"""

MOTOR = """mm
Housing|Frame|Finned case that holds the stator and sheds heat.|finned|z|190|190|240|aluminium|at|0,125,0|1|single|14
Feet|Frame|Bolt the motor to its base.|box|x|40|58|170|aluminium|at|58,29,0|2|mirror|0
Stator|Stator|Laminated core that carries the windings.|windings|z|160|160|130|copper|inside|Housing|1|single|12
Rotor|Rotor|Turned by the stator's rotating magnetic field.|finned|z|84|84|120|steel|inside|Stator|1|single|16
Shaft|Rotor|Carries torque out of the motor.|shaft|z|28|28|400|steel|at|0,125,20|1|single|0
Front end shield|Frame|Closes the housing and holds the front bearing.|cylinder|z|186|186|24|aluminium|front|Housing|1|single|0
Rear end shield|Frame|Closes the housing and holds the rear bearing.|cylinder|z|186|186|24|aluminium|behind|Housing|1|single|0
Front bearing|Rotor|Supports the shaft at the output end.|tube|z|62|62|16|steel|at|0,125,140|1|single|0
Rear bearing|Rotor|Supports the shaft at the fan end.|tube|z|62|62|16|steel|at|0,125,-140|1|single|0
Cooling fan|Cooling|Blows air along the housing fins.|blades|z|150|150|22|plastic|at|0,125,-160|1|single|8
Fan cover|Cooling|Guards the fan and guides its air.|cage|z|188|188|50|dark-metal|at|0,125,-168|1|single|12
Terminal box|Electrical|Protects the supply connections.|box|y|90|55|90|dark-metal|at|0,240,20|1|single|0
Terminal block|Electrical|Joins the supply wires to the windings.|circuit|y|60|14|50|plastic|inside|Terminal box|1|single|0"""

JET = """mm
Fan case|Casing|Surrounds the fan and contains a broken blade.|tube|z|1900|1900|650|aluminium|at|0,950,1350|1|single|0
Spinner|Fan|Guides air smoothly into the fan.|cone|z|480|480|380|aluminium|at|0,950,1640|1|single|0
Fan|Fan|Moves most of the air that makes thrust.|blades|z|1740|1740|220|aluminium|at|0,950,1340|1|single|22
Bypass vanes|Fan|Straighten the air that flows around the core.|blades|z|1740|1740|90|steel|at|0,950,1090|1|single|12
Low-pressure compressor|Compressor|First stages that squeeze the core air.|finned|z|800|800|320|aluminium|at|0,950,880|1|single|4
High-pressure compressor|Compressor|Later stages that raise the pressure further.|finned|z|620|620|700|steel|at|0,950,360|1|single|9
Combustion chamber|Combustor|Burns fuel in the compressed air.|tube|z|720|720|360|copper|at|0,950,-180|1|single|0
Fuel nozzles|Combustor|Spray fuel into the combustion chamber.|cylinder|y|40|120|40|brass|at|0,950,-60,z330|12|ring|0
High-pressure turbine|Turbine|Takes energy from hot gas to drive the compressor.|blades|z|720|720|110|steel|at|0,950,-430|1|single|36
Low-pressure turbine|Turbine|Drives the fan through the inner shaft.|finned|z|860|860|420|dark-metal|at|0,950,-710|1|single|5
Main shaft|Rotor|Links the low-pressure turbine to the fan.|shaft|z|130|130|2500|steel|at|0,950,300|1|single|0
Shaft bearings|Rotor|Hold the shaft in line.|tube|z|230|230|60|steel|at|0,950,1180|1|single|0
Exhaust nozzle|Exhaust|Speeds up the leaving gas.|tube|z|880|880|480|dark-metal|at|0,950,-1170|1|single|0
Exhaust cone|Exhaust|Shapes the gas path behind the turbine.|dome|z|460|460|420|steel|at|0,950,-1140|1|single|0
Accessory gearbox|Accessories|Drives the pumps and generator from the engine.|box|x|520|220|300|aluminium|at|0,480,300|1|single|0"""

BLUEPRINTS = [
    (re.compile(r"\b(?:cordless|power|battery|electric) (?:hand )?drills?\b|^\s*drill\s*$", re.I), DRILL, "Pistol-grip cordless drill with its motor, gearbox and battery separated."),
    (re.compile(r"\b(?:office|desk|swivel|computer|gaming) chairs?\b", re.I), CHAIR, "Swivel chair with its seat, back, mechanism and base separated."),
    (re.compile(r"^\s*(?:an? |the )?(?:electric|induction|ac|dc) motors?\s*$", re.I), MOTOR, "Induction motor with its stator, rotor, shaft and cooling separated."),
    (re.compile(r"\b(?:jet engine|turbofan|turbojet)s?\b", re.I), JET, "Turbofan engine with its fan, compressors, combustor and turbines separated."),
    (re.compile(r"\b(?:motorcycle|motorbike)s?\b", re.I), MOTORCYCLE, "Motorcycle with its engine, running gear and controls separated."),
    (re.compile(r"\b(?:bicycle|bike|push ?bike)s?\b", re.I), BICYCLE, "Bicycle with its frame, wheels, steering and drivetrain separated."),
    (re.compile(r"^\s*(?:a |the )?(?:petrol |gasoline |family |passenger |sports |rear-wheel-drive )?(?:car|automobile|sedan)\s*$", re.I), CAR, "Front-engine, rear-wheel-drive car with its body and running gear separated."),
    (re.compile(r"\b(?:desk|table|pedestal|electric) fan\b", re.I), DESK_FAN, "Electric fan with its motor, bearings and guards separated."),
    (re.compile(r"\bwind (?:turbine|mill|generator)\b", re.I), WIND_TURBINE, "Three-blade wind turbine with its drivetrain separated."),
    (re.compile(r"\bdam\b", re.I), DAM, "Concrete hydroelectric dam with its water and power paths separated."),
    (re.compile(r"\b(?:nuclear|pressurized[- ]water|pwr)\b.*\b(?:reactor|plant|station)\b|^\s*pwr\s*$", re.I), REACTOR, "Schematic pressurized-water reactor plant with its main systems separated."),
]


def _row(item: dict) -> dict:
    if item["place"] == "at":
        x, y, z, *ring = item["target"].split(",")
        item["pos"], item["target"], item["ring"] = [x, y, z], "", ring[0] if ring else ""
    return item


def find_blueprint(name: str) -> dict | None:
    """The ready layout for a name: one written by hand, or one of the templates."""
    return by_hand(name) or templates.find(name)


def by_hand(name: str) -> dict | None:
    if not terms(name):
        return None
    for pattern, table, summary in BLUEPRINTS:
        if pattern.search(name):
            unit, *rows = table.splitlines()
            keys = ("name", "system", "role", "shape", "axis", "w", "h", "d", "material", "place", "target", "count", "pattern", "detail")
            return {"summary": summary, "unit": unit, "parts": [_row(dict(zip(keys, row.split("|")))) for row in rows]}
    return None
