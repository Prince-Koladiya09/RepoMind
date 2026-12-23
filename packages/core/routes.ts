import ts from "typescript";
export function literal(n?: ts.Node) {
  return n && ts.isStringLiteralLike(n) ? n.text : undefined;
}
export function field(n: ts.Node | undefined, key: string) {
  if (!n || !ts.isObjectLiteralExpression(n)) return;
  const prop = n.properties.find((p) => p.name?.getText() === key);
  return prop && ts.isPropertyAssignment(prop) ? prop.initializer : prop;
}
const verbs = /^(get|post|put|delete|patch|options|head|all)$/i;
export function route(n: ts.Node, path: string) {
  if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
    const verb = n.expression.name.text,
      args = n.arguments;
    if (verb === "route") {
      const method = literal(field(args[0], "method")),
        url = literal(field(args[0], "url"));
      if (method && url)
        return {
          name: method.toUpperCase() + " " + url,
          handler: field(args[0], "handler"),
        };
    }
    const url = literal(args[0]);
    if (verbs.test(verb) && url?.startsWith("/") && args.length > 1)
      return { name: verb.toUpperCase() + " " + url, handler: args.at(-1) };
  }
  if (
    (ts.isFunctionDeclaration(n) || ts.isVariableDeclaration(n)) &&
    n.name &&
    ts.isIdentifier(n.name)
  ) {
    const name = n.name.getText();
    const file = path.replace(/^\/(src\/)?/, "").replace(/\.[jt]sx?$/, "");
    if (file.startsWith("app/") && file.endsWith("/route") && verbs.test(name))
      return { name: name + " " + (file.slice(3, -6) || "/"), handler: n };
    if (
      file.startsWith("pages/api/") &&
      ts.isFunctionDeclaration(n) &&
      n.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword)
    )
      return {
        name: "ALL " + file.slice(5).replace(/\/index$/, ""),
        handler: n,
      };
  }
}
export function request(n: ts.CallExpression) {
  if (n.expression.getText() !== "fetch") return;
  const url = literal(n.arguments[0]);
  if (!url) return;
  const method = field(n.arguments[1], "method");
  if (method && !literal(method)) return;
  try {
    return {
      method: literal(method)?.toUpperCase() ?? "GET",
      path: new URL(url, "http://localhost").pathname,
    };
  } catch {
    return;
  }
}
