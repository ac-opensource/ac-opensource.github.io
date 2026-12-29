package io.github.acopensource.orbit

import org.junit.Assert.assertEquals
import org.junit.Test

class SearchTest {
    private val project = Project("ITVX","Streaming","Production",listOf("Player controls"),emptyList(),emptyList())
    private val article = Post("playback","Inside ITVX","","","",listOf("Media"),
        listOf(Block("paragraph","Player controls"),Block("image","photos/picture.jpg",alt="Moonlit hillside"),
            Block("figure","figures/chart.png",alt="Orbit diagram")))
    private val article2 = article.copy(slug="second")
    private val site = Catalog(listOf(project),listOf(article,article2),"","","",emptyList(),emptyList(),emptyList(),
        Overview("","","","","","","","",listOf(project.title),emptyList()))

    @Test fun crossSectionSearchFindsBodyTextAndClearsToMenu() {
        assertEquals(Results(site.projects,site.posts),site.search("menu","  PLAYER  "))
        assertEquals(Results(emptyList(),emptyList()),site.search("menu"," "))
        assertEquals(emptyList<Post>(),site.search("Logs","picture.jpg").posts)
        assertEquals(emptyList<Post>(),site.search("Logs","chart.png").posts)
        assertEquals(site.posts,site.search("Logs","Moonlit").posts)
        assertEquals(site.posts,site.search("Logs","diagram").posts)
        assertEquals(Results(site.projects,emptyList()),site.search("Work","ITVX"))
    }

    @Test fun removingQueryRespectsSavedFilterAndStableSlug() {
        val saved = setOf("second")
        assertEquals(emptyList<Post>(),site.search("Logs","absent",saved).posts)
        assertEquals(listOf(article2),site.search("Logs","",saved).posts)
        assertEquals(listOf(article2),site.search("Logs","media",saved).posts)
        assertEquals(emptyList<Post>(),site.search("Logs","",emptySet()).posts)
        assertEquals(site.posts,site.search("Logs","").posts)
    }

    @Test fun wordsCanMatchDifferentFieldsInAnyOrderWithoutLosingScope() {
        assertEquals(Results(site.projects,site.posts),site.search("menu"," controls  +  ITvx "))
        assertEquals(Results(site.projects,emptyList()),site.search("Work","production player"))
        assertEquals(listOf(article2),site.search("Logs","HILLSIDE  ITVX media",setOf("second")).posts)
        assertEquals(emptyList<Post>(),site.search("Logs","ITVX absent").posts)
        assertEquals(emptyList<Post>(),site.search("Logs","itvx picture.jpg").posts)
        assertEquals(emptyList<Post>(),site.search("Logs","+++").posts)
    }

    @Test fun accentsAreOptionalAndLanguageNamesKeepTheirPunctuation() {
        val native=project.copy(paragraphs=listOf("C++ for café menus"))
        val managed=project.copy(paragraphs=listOf("C# for cafe\u0301 menus"))
        val variants=site.copy(projects=listOf(native,managed))
        assertEquals(variants.projects,variants.search("Work","cafe").projects)
        assertEquals(listOf(native),variants.search("Work","CAFÉ C++").projects)
        assertEquals(listOf(managed),variants.search("Work","C# cafe").projects)
        assertEquals(emptyList<Project>(),site.search("Work","C++").projects)
    }

    @Test fun projectSearchUsesTheScreenshotDescriptionWithoutIndexingAssetPaths() {
        val illustrated=project.copy(images=listOf("work/live.webp"),imageDescriptions=listOf("Six Nations screen"))
        val catalog=site.copy(projects=listOf(illustrated))
        assertEquals(listOf(illustrated),catalog.search("Work","Nations streaming").projects)
        assertEquals(emptyList<Project>(),catalog.search("Work","live.webp").projects)
        assertEquals("Six Nations screen",illustrated.imageLabel(0))
        assertEquals("ITVX screenshot 1",illustrated.copy(imageDescriptions=emptyList()).imageLabel(0))
    }
}
