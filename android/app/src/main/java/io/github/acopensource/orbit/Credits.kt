package io.github.acopensource.orbit

internal fun Page.credits() {
    content.apply {
        heading("Worlds & sky",24)
        gap(12)
        copy("Planet maps, Earth night lights, ocean reflections, clouds, the Sun, Moon, Saturn’s rings and Milky Way by Solar System Scope (INOVE), licensed under Creative Commons Attribution 4.0 International.")
        gap(12)
        copy("The app packs, reprojects, recolors, lights and animates these maps. Distances, orbits and time are artistic interpretations.")
        external("Solar System Scope","https://www.solarsystemscope.com/textures/",tint)
        external("CC BY 4.0","https://creativecommons.org/licenses/by/4.0/",tint)
        gap(14)
        copy("Lunar elevations from NASA’s Lunar Reconnaissance Orbiter laser altimeter (LOLA). The CGI Moon Kit was prepared by Ernie Wright at NASA’s Scientific Visualization Studio. Fine crater relief, airborne dust and the aurora are simulated.")
        external("NASA CGI Moon Kit","https://science.nasa.gov/svs/cgi-moon-kit/",tint)
        gap(28)
        heading("Sound",24)
        gap(12)
        copy("Original score and flight effects generated with OpenAI Sound, edited into a loop and mixed live with the camera movement.")
        gap(28)
        heading("Typography",24)
        gap(12)
        copy("Space Grotesk and Manrope are distributed under the SIL Open Font License. Both licenses are included with the app.")
    }
}
