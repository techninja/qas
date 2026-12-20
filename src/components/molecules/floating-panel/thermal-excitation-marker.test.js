/**
 * Browser checks for subatomic-expansion task 5.13: every Phase C quantity
 * identified as illustrative is marked where the UI exposes it.
 * **Validates: Requirements 15.5, 23.1, 23.2**
 */
import { expect } from "@open-wc/testing";
import { SUBATOMIC_EXPERIMENTS } from "#data/experimentCatalogSubatomic.js";
import { photonPickerChildren } from "#pages/sandbox/sandboxFieldRadiationPhoton.js";
import { energyEv, photonBand, photonColour } from "#sim/particlePalette.js";

describe("Phase C illustrative markers", () => {
  it("marks the thermal rate, lifetime, and reduced level model in the Developer drawer", async () => {
    const html = await (await fetch("/src/index.html")).text();
    const doc = new DOMParser().parseFromString(html, "text/html");
    const line = doc.getElementById("thermalExcitationRate");
    const tag = line?.querySelector('.illustrative-tag[role="note"]');
    expect(line?.textContent).to.contain("Thermal collisional-excitation rate");
    expect(line?.textContent).to.contain("4-frame mean lifetime");
    expect(line?.textContent).to.contain("reduced strong-line levels");
    expect(tag?.textContent?.trim()).to.equal("illustrative");
    expect(tag?.getAttribute("title")).to.match(
      /temperature-scaled collision probability/,
    );
    expect(tag?.getAttribute("title")).to.match(
      /four-frame mean excited-state lifetime/,
    );
  });

  it("marks the sodium flame scene collision rate", () => {
    const scene = SUBATOMIC_EXPERIMENTS.find(
      (item) => item.id === "flame_sodium",
    );
    expect(scene?.marker?.text).to.equal(
      "thermal excitation rate illustrative",
    );
    expect(scene?.marker?.why).to.contain(
      "collision probability is illustrative",
    );
    expect(scene?.marker?.why).to.contain("D-line wavelengths are sourced");
    expect(scene?.desc).to.contain("line wavelengths are sourced");
  });

  it("marks the illustrative photon-interaction geometry and angle distribution", () => {
    const host = document.createElement("div");
    host.append(...photonPickerChildren(document));
    const line = host.querySelector("[data-photon-interaction-note]");
    const tag = line?.querySelector('.illustrative-tag[role="note"]');
    expect(line?.textContent).to.contain("Photon interaction geometry");
    expect(tag?.textContent).to.equal("illustrative");
    expect(tag?.getAttribute("title")).to.contain("20 pm photoelectric radius");
    expect(tag?.getAttribute("title")).to.contain(
      "Compton encounters out to 100 pm",
    );
    expect(tag?.getAttribute("title")).to.contain("uniform Compton-angle draw");
  });

  it("colours both sodium D lines as solid spectral yellow", () => {
    for (const nm of [588.995, 589.5924]) {
      const eV = energyEv(nm);
      const rgb = photonColour(eV);
      expect(photonBand(eV).style, `${nm} nm band`).to.equal("solid");
      expect(rgb[0], `${nm} nm red`).to.equal(255);
      expect(rgb[1], `${nm} nm green`).to.be.greaterThan(100);
      expect(rgb[2], `${nm} nm blue`).to.be.lessThan(30);
    }
  });
});
