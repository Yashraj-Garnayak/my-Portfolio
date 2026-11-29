export default function Writing({ site }) {
  const blog = site.links.find((link) => link.label === 'Blog');
  return (
    <section id="writing" className="panel" aria-labelledby="writing-h">
      <div className="head reveal"><p className="eyebrow">Writing</p><h2 id="writing-h">Guides I <em>wrote.</em></h2></div>
      <ul className="posts">
        {site.posts.map((post) => (
          <li key={post.url} className="reveal"><h3><a href={post.url}>{post.title}</a></h3><time dateTime={post.date}>{post.label}</time></li>
        ))}
      </ul>
      {blog && <p className="more"><a href={blog.url}>All posts on Hashnode</a></p>}
    </section>
  );
}
