// The skill or group each environment-effect modifier is filtered on. Hand-written for Axis.
//
// ESI's /dogma/effects publishes every beacon effect's modifiers but drops the filter argument: a
// LocationRequiredSkillModifier arrives without its skill, a LocationGroupModifier without its group.
// build-system-effects.mjs fills it in from here, keyed by CCP's effect NAME. Each rule says why,
// from CCP's own naming: the effect name, or the attribute the modifier writes.
//
// A rule matches the effect's modifiers by `attr` (the modified attribute), narrowed by `func` and
// `from` (the beacon attribute it reads) where an effect has several modifiers on one attribute.
// `skills` lists every skill the modifier reaches; the engine matches an item's DIRECT required
// skills only, so capital variants that require only their own capital skill are listed beside the
// subcapital one. An item requiring any of them is modified once.

const MLO = 'Missile Launcher Operation';
const REPAIR = ['Repair Systems', 'Capital Repair Systems'];                       // armor repairers
const SHIELD_OP = ['Shield Operation', 'Capital Shield Operation'];                // shield boosters
const missileDamage = (skills, why) => ['emDamage', 'thermalDamage', 'kineticDamage', 'explosiveDamage'].map(attr => ({ attr, skills, why }));
const group = (name, attr, why) => [{ attr, group: name, why }];

export const FILTERS = {
  // Turret and Vorton damage, by the weapon class the effect is named for.
  systemSmallEnergyDamage: [{ attr: 'damageMultiplier', skills: ['Small Energy Turret'], why: 'named: small energy' }],
  systemSmallProjectileDamage: [{ attr: 'damageMultiplier', skills: ['Small Projectile Turret'], why: 'named: small projectile' }],
  systemSmallHybridDamage: [{ attr: 'damageMultiplier', skills: ['Small Hybrid Turret'], why: 'named: small hybrid' }],
  systemSmallPrecursorTurretDamage: [{ attr: 'damageMultiplier', skills: ['Small Precursor Weapon'], why: 'named: small precursor' }],
  systemSmallUpwellTurretDamage: [{ attr: 'damageMultiplier', skills: ['Small Vorton Projector'], why: 'named: small Upwell (Vorton) turret' }],
  systemDamageMultiplierGunnery: [{ attr: 'damageMultiplier', skills: ['Gunnery'], why: 'named: gunnery' }],
  systemTracking: [{ attr: 'trackingSpeed', skills: ['Gunnery'], why: 'a ship-located tracking modifier: turrets' }],
  dungeonTurretTrackingBonus: [{ attr: 'trackingSpeed', skills: ['Gunnery'], why: 'named: turret tracking' }],
  systemUpwellDamageMultiplier: [{ attr: 'damageMultiplier', skills: ['Vorton Projector Operation'], why: 'named: Upwell (Vorton) damage' }],
  systemUpwellAoeCloudSize: [{ attr: 'aoeCloudSize', skills: ['Vorton Projector Operation'], why: 'named: Upwell explosion radius' }],
  systemUpwellAoeVelocity: [{ attr: 'aoeVelocity', skills: ['Vorton Projector Operation'], why: 'named: Upwell explosion velocity' }],

  // Missiles: charge attributes, reached through the owner's missile skills.
  systemDamageEmMissiles: [{ attr: 'emDamage', skills: [MLO], why: 'named: missiles' }],
  systemDamageThermalMissiles: [{ attr: 'thermalDamage', skills: [MLO], why: 'named: missiles' }],
  systemDamageKineticMissiles: [{ attr: 'kineticDamage', skills: [MLO], why: 'named: missiles' }],
  systemDamageExplosiveMissiles: [{ attr: 'explosiveDamage', skills: [MLO], why: 'named: missiles' }],
  systemMissileVelocity: [{ attr: 'maxVelocity', skills: [MLO], why: 'named: missile velocity' }],
  systemAoeVelocity: [{ attr: 'aoeVelocity', skills: [MLO], why: 'explosion velocity is a missile charge attribute' }],
  systemAoeCloudSize: [{ attr: 'aoeCloudSize', skills: [MLO], why: 'explosion radius is a missile charge attribute' }],
  systemRocketEmDamage: missileDamage(['Rockets'], 'named: rockets').slice(0, 1),
  systemRocketThermalDamage: missileDamage(['Rockets'], 'named: rockets').slice(1, 2),
  systemRocketKineticDamage: missileDamage(['Rockets'], 'named: rockets').slice(2, 3),
  systemRocketExplosiveDamage: missileDamage(['Rockets'], 'named: rockets').slice(3, 4),
  systemStandardMissileEmDamage: missileDamage(['Light Missiles'], 'named: standard (light) missiles').slice(0, 1),
  systemStandardMissileThermalDamage: missileDamage(['Light Missiles'], 'named: standard (light) missiles').slice(1, 2),
  systemStandardMissileKineticDamage: missileDamage(['Light Missiles'], 'named: standard (light) missiles').slice(2, 3),
  systemStandardMissileExplosiveDamage: missileDamage(['Light Missiles'], 'named: standard (light) missiles').slice(3, 4),

  // Bombs: charges, through Bomb Deployment.
  systemDamageEMBombs: [{ attr: 'emDamage', skills: ['Bomb Deployment'], why: 'named: bombs' }],
  systemDamageThermalBombs: [{ attr: 'thermalDamage', skills: ['Bomb Deployment'], why: 'named: bombs' }],
  systemDamageKineticBombs: [{ attr: 'kineticDamage', skills: ['Bomb Deployment'], why: 'named: bombs' }],
  systemDamageExplosiveBombs: [{ attr: 'explosiveDamage', skills: ['Bomb Deployment'], why: 'named: bombs' }],
  systemNeutBombs: [{ attr: 'energyNeutralizerAmount', skills: ['Bomb Deployment'], why: 'named: neut bombs' }],
  systemGravimetricECMBomb: [{ attr: 'scanGravimetricStrengthBonus', skills: ['Bomb Deployment'], why: 'named: ECM bomb' }],
  systemLadarECMBomb: [{ attr: 'scanLadarStrengthBonus', skills: ['Bomb Deployment'], why: 'named: ECM bomb' }],
  systemMagnetrometricECMBomb: [{ attr: 'scanMagnetometricStrengthBonus', skills: ['Bomb Deployment'], why: 'named: ECM bomb' }],
  systemRadarECMBomb: [{ attr: 'scanRadarStrengthBonus', skills: ['Bomb Deployment'], why: 'named: ECM bomb' }],

  // Drones and fighters.
  systemDamageDrones: [{ attr: 'damageMultiplier', skills: ['Drones'], why: 'named: drones' }],
  systemDamageFighters: [{ attr: 'damageMultiplier', skills: ['Fighters'], why: 'named: fighters' }],
  systemDroneTracking: [{ attr: 'trackingSpeed', skills: ['Drones'], why: 'named: drone tracking' }],
  systemDroneSpeedBonusPercent: [{ attr: 'maxVelocity', skills: ['Drones'], why: 'named: drone speed' }],
  systemDroneDamageBonusPercent: [{ attr: 'damageMultiplier', skills: ['Drones'], why: 'named: drone damage' }],

  // Smart bombs and capacitor warfare: by module group.
  systemSmartBombRange: group('Smart Bomb', 'empFieldRange', 'named: smart bomb range'),
  systemSmartBombEmDamage: group('Smart Bomb', 'emDamage', 'named: smart bomb damage'),
  systemSmartBombThermalDamage: group('Smart Bomb', 'thermalDamage', 'named: smart bomb damage'),
  systemSmartBombKineticDamage: group('Smart Bomb', 'kineticDamage', 'named: smart bomb damage'),
  systemSmartBombExplosiveDamage: group('Smart Bomb', 'explosiveDamage', 'named: smart bomb damage'),
  systemEnergyNeutMultiplier: group('Energy Neutralizer', 'energyNeutralizerAmount', 'named: energy neutralizer'),
  systemEnergyVampireMultiplier: group('Energy Nosferatu', 'powerTransferAmount', 'named: energy vampire (Nosferatu)'),
  systemRemoteCapTransmitterAmount: group('Remote Capacitor Transmitter', 'powerTransferAmount', 'named: remote cap transmitter'),
  // Volatile Ice Storm (24.02): grows the Cryonic Synchronizer's overheat bonus. CCP's FSD dump names
  // group 5140, as does eos Effect13098 ('Rig Synchronizer').
  systemCryostormOverloadBonus: group('Rig Synchronizer', 'rigCryostormOverloadBonus', 'FSD dump: group 5140, Rig Synchronizer'),
  systemWebifierStrengthMultiplier: group('Stasis Web', 'speedFactor', 'named: webifier strength'),
  systemTargetPainterMultiplier: [{ attr: 'signatureRadiusBonus', skills: ['Target Painting'], why: 'named: target painter' }],

  // Repair, local and remote.
  systemArmorRepairAmount: [{ attr: 'armorDamageAmount', skills: REPAIR, why: 'named: armor repair' }],
  systemShieldRepairAmountShieldSkills: [{ attr: 'shieldBonus', skills: SHIELD_OP, why: 'named: shield repair, shield skills' }],
  systemArmorRemoteRepairAmount: [{ attr: 'armorDamageAmount', skills: ['Remote Armor Repair Systems', 'Capital Remote Armor Repair Systems'], why: 'named: remote armor repair' }],
  systemShieldRemoteRepairAmount: [{ attr: 'shieldBonus', skills: ['Shield Emission Systems', 'Capital Shield Emission Systems'], why: 'named: remote shield repair' }],

  // Mining and exploration.
  systemMiningCycleTimeBonus: [{ attr: 'duration', skills: ['Mining'], why: 'named: mining cycle time' }],
  dungeonMiningLaserDurationBonus: [{ attr: 'duration', skills: ['Mining'], why: 'named: mining laser duration' }],

  // Storms: several modifiers each, told apart by the beacon attribute each one reads.
  systemPlasmaStorm: [
    { func: 'LocationRequiredSkillModifier', attr: 'damageMultiplier', skills: ['Gunnery'], why: 'ship-located damage multiplier: turrets' },
    { func: 'OwnerRequiredSkillModifier', attr: 'damageMultiplier', skills: ['Drones', 'Fighters'], why: 'owner-skill damage multiplier: drones and fighters (two modifiers)' },
    ...missileDamage([MLO], 'owner-skill charge damage: missiles'),
    { func: 'LocationRequiredSkillModifier', attr: 'trackingSpeed', skills: ['Gunnery'], why: 'ship-located tracking: turrets' },
    { func: 'OwnerRequiredSkillModifier', attr: 'trackingSpeed', skills: ['Drones'], why: 'owner-skill tracking: drones' },
    { attr: 'aoeCloudSize', skills: [MLO], why: 'explosion radius: missiles' },
    { attr: 'fighterAbilityAttackMissileExplosionRadius', skills: ['Fighters'], why: 'a fighter ability attribute' },
    { attr: 'fighterAbilityMissilesExplosionRadius', skills: ['Fighters'], why: 'a fighter ability attribute' },
  ],
  systemGammaStorm: [
    { attr: 'armorDamageAmount', skills: ['Remote Armor Repair Systems', 'Capital Remote Armor Repair Systems'], why: 'reads armorDamageAmountMultiplierRemote: remote armor repairers' },
    { attr: 'shieldBonus', skills: ['Shield Emission Systems', 'Capital Shield Emission Systems'], why: 'reads shieldBonusMultiplierRemote: remote shield boosters' },
  ],
  systemExoticStorm: [
    { attr: 'duration', from: 'miningDurationMultiplier', skills: ['Mining'], why: 'reads miningDurationMultiplier: mining lasers' },
    { attr: 'duration', from: 'armorRepairDurationBonus', skills: REPAIR, why: 'reads armorRepairDurationBonus: armor repairers' },
    { attr: 'duration', from: 'shieldBoosterDurationBonus', skills: SHIELD_OP, why: 'reads shieldBoosterDurationBonus: shield boosters' },
  ],
  systemElectricalStorm: [
    { attr: 'virusCoherence', skills: ['Hacking', 'Archaeology'], why: 'virus coherence: data and relic analyzers' },
    { attr: 'baseSensorStrength', skills: ['Astrometrics'], why: 'reads scanProbeStrengthBonus: scanner probes' },
  ],
};

// Incursion beacons (Sansha and Drifter: effect OffensiveDefensiveReduction). ESI has no modifiers for
// this effect at all, so it is written out whole. The beacon carries shield and armor
// *ResistanceBonus attributes and one systemEffectDamageReduction; the resistances go to the ship's
// matching resonances, and the damage reduction to everything the fit shoots with: turrets, missiles,
// smart bombs and drones.
export const WHOLE = {
  OffensiveDefensiveReduction: [
    ...['Em', 'Thermal', 'Kinetic', 'Explosive'].flatMap(d => ['shield', 'armor'].map(layer =>
      ({ func: 'ItemModifier', domain: 'shipID', operation: 6, attr: `${layer}${d}DamageResonance`, from: `${layer}${d}DamageResistanceBonus` }))),
    { func: 'LocationRequiredSkillModifier', domain: 'shipID', operation: 6, attr: 'damageMultiplier', from: 'systemEffectDamageReduction', skills: ['Gunnery'] },
    { func: 'OwnerRequiredSkillModifier', domain: 'charID', operation: 6, attr: 'damageMultiplier', from: 'systemEffectDamageReduction', skills: ['Drones'] },
    ...['emDamage', 'thermalDamage', 'kineticDamage', 'explosiveDamage'].flatMap(attr => [
      { func: 'OwnerRequiredSkillModifier', domain: 'charID', operation: 6, attr, from: 'systemEffectDamageReduction', skills: [MLO] },
      { func: 'LocationGroupModifier', domain: 'shipID', operation: 6, attr, from: 'systemEffectDamageReduction', group: 'Smart Bomb' },
    ]),
  ],
};
