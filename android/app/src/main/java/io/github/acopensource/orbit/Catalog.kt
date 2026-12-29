package io.github.acopensource.orbit

import android.content.res.AssetManager
import android.graphics.BitmapFactory
import org.json.JSONObject
import java.io.IOException
import java.text.Normalizer

internal const val SITE = "https://ac-opensource.github.io"

internal data class Link(val label: String, val url: String)
internal data class Project(val title:String, val domain:String, val group:String,
    val paragraphs:List<String>,val images:List<String>,val links:List<Link>,val aspects:List<Float> = emptyList(),
    val imageDescriptions:List<String> = emptyList()) {
    val searchText=searchable((listOf(title,domain,group)+paragraphs+imageDescriptions).joinToString(" "))
    fun imageLabel(index:Int):String {
        val alt=imageDescriptions.getOrNull(index).orEmpty()
        if(alt.isBlank()) return "$title screenshot ${index+1}"
        return if(images.size==1) alt else "$alt, screenshot ${index+1}"
    }
}
internal data class Block(val type:String, val text:String, val aspect:Float=0f, val alt:String="",
    val links:List<Link> = emptyList()) {
    val isArt get()=type=="image" || type=="figure"
}
internal data class Post(val slug:String, val title:String, val summary:String, val date:String,
    val duration:String, val topics:List<String>, val blocks:List<Block>) {
    val searchText=searchable((listOf(title,summary)+topics+blocks.map { if(it.isArt) it.alt else it.text }).joinToString(" "))
}
internal data class Job(val dates:String, val title:String, val company:String, val bullets:List<String>)
internal data class BriefSection(val label:String, val title:String, val text:String)
internal data class ReadingLink(val label:String,val route:String)
internal data class Overview(val greeting:String,val role:String,val intro:String,
    val about:String,val skills:String,val work:String,val contact:String,val stamp:String,
    val projects:List<String>,val highlights:List<ReadingLink>)
internal data class Briefing(val name:String, val title:String, val summary:String,
    val sections:List<BriefSection>, val links:List<ReadingLink>)
internal data class Skill(val label:String, val items:List<String>)

private fun JSONObject.strings(name:String): List<String> {
    val array = getJSONArray(name)
    return List(array.length(),array::getString)
}

private fun <T> JSONObject.entries(name:String, convert:JSONObject.()->T): List<T> {
    val array = getJSONArray(name)
    return List(array.length()) { array.getJSONObject(it).convert() }
}

private fun JSONObject.links()=if(has("links"))
    entries("links") { Link(getString("label"),getString("url")) } else emptyList()

private fun JSONObject.readingLinks(name:String)=entries(name) {
    ReadingLink(getString("label"),getString("route"))
}

private fun AssetManager.photoAspect(path:String):Float {
    val bounds=BitmapFactory.Options().apply { inJustDecodeBounds=true }
    try {
        open(path).use { BitmapFactory.decodeStream(it,null,bounds) }
    } catch (_:IOException) {
        return 0f
    }
    return if(bounds.outWidth>0 && bounds.outHeight>0) bounds.outWidth.toFloat()/bounds.outHeight else 0f
}

internal data class Catalog(
    val projects:List<Project>, val posts:List<Post>, val professional:String, val personal:String,
    val summary:String, val roles:List<Job>, val skills:List<Skill>, val briefings:List<Briefing>,
    val home:Overview
) {
    companion object {
        fun read(assets:AssetManager): Catalog {
            val root = JSONObject(assets.open("catalog.json").bufferedReader().use { it.readText() })
            val about = root.getJSONObject("about")
            val resume = root.getJSONObject("resume")
            return Catalog(
                root.entries("projects") {
                    val shots=strings("images")
                    Project(getString("title"),getString("domain"),getString("group"),strings("paragraphs"),shots,
                        links(),shots.map { assets.photoAspect(it).takeIf { ratio -> ratio>0f } ?: .5f },
                        strings("imageDescriptions"))
                },
                root.entries("posts") {
                    Post(getString("slug"),getString("title"),getString("summary"),getString("date"),
                        getString("readingTime"),strings("topics"),entries("blocks") {
                            val type=getString("type")
                            val text=getString("text")
                            val block=Block(type,text,alt=optString("alt"),links=links())
                            if(block.isArt) block.copy(aspect=assets.photoAspect(text)) else block
                        })
                },
                about.getString("professional"),about.getString("personal"),resume.getString("summary"),
                resume.entries("experience") { Job(getString("dates"),getString("title"),getString("company"),strings("bullets")) },
                resume.entries("skills") { Skill(getString("label"),strings("items")) },
                root.entries("briefings") {
                    Briefing(getString("name"),getString("title"),getString("summary"),
                        entries("sections") { BriefSection(getString("label"),getString("title"),getString("text")) },
                        readingLinks("links"))
                },
                root.getJSONObject("home").run {
                    Overview(getString("greeting"),getString("role"),getString("intro"),
                        getString("about"),getString("skills"),getString("work"),getString("contact"),
                        getString("stamp"),strings("projects"),readingLinks("highlights"))
                }
            )
        }
    }
}

internal data class Results(val projects: List<Project>, val posts: List<Post>)

private val marks=Regex("""\p{M}+""")
private val words=Regex("""[\p{L}\p{N}]+(?:\.[\p{L}\p{N}]+)*(?:\+\+|#)?""")
private fun searchable(text:String)=Normalizer.normalize(text.lowercase(),Normalizer.Form.NFD).replace(marks,"")

internal fun Catalog.search(section:String, query:String, saved:Set<String>? = null): Results {
    val text=searchable(query.trim())
    val terms=words.findAll(text).map { it.value }.distinct().toList()
        .ifEmpty { if(text.isEmpty()) emptyList() else listOf(text) }
    fun String.matchesAll()=terms.all { contains(it) }
    val global = section=="menu" && terms.isNotEmpty()
    return Results(
        if (global || section=="Work") projects.filter { it.searchText.matchesAll() } else emptyList(),
        if (global || section=="Logs") posts.filter {
            (saved==null || it.slug in saved) && it.searchText.matchesAll()
        } else emptyList()
    )
}
