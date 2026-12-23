export const cases = [
 ["renders","function Button(){}; function Page(){return <Button/>}","Page","Button"],
 ["constructs","class Foo{};function build(){return new Foo()}","build","Foo"],
 ["references","function dbl(n:number){return n*2};function run(){[1].map(dbl)}","run","dbl"],
 ["calls","const api={get:()=>1}; function read(){api.get()}","read","get"],
 ["calls","interface Store{read():number};class Disk implements Store{read(){return 1}};function run(s:Store){s.read()}","run","read","possible"],
 ["calls","function save(){};app.post('/items',()=>save())","POST /items","save"],
 ["calls","function list(){};fastify.route({method:'GET',url:'/api',handler:()=>list()})","GET /api","list"],
 ["overrides","class A{go(){}};class B extends A{go(){}}","go","go"],
 ["implements","interface I{};class A implements I{}","A","I"],
 ["extends","class A{};class B extends A{}","B","A"],
 ["uses-type","type Item={};function view(i:Item){}","view","Item"],
] as const
